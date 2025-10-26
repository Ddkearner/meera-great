
import React, { useState, useRef } from 'react';
import { GoogleGenAI, Modality } from '@google/genai';
import { UploadIcon, WandIcon } from './Icons';

const ImageEditor: React.FC = () => {
    const [originalImage, setOriginalImage] = useState<string | null>(null);
    const [editedImage, setEditedImage] = useState<string | null>(null);
    const [prompt, setPrompt] = useState<string>('');
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);

    const fileInputRef = useRef<HTMLInputElement>(null);
    const aiRef = useRef<GoogleGenAI | null>(null);

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            setEditedImage(null);
            setError(null);
            const reader = new FileReader();
            reader.onloadend = () => {
                setOriginalImage(reader.result as string);
            };
            reader.readAsDataURL(file);
        }
    };

    const fileToBase64 = (file: string): string => {
        return file.split(',')[1];
    };
    
    const getMimeType = (file: string): string => {
        return file.split(';')[0].split(':')[1];
    };

    const handleGenerate = async () => {
        if (!originalImage || !prompt) {
            setError('Please upload an image and provide an editing prompt.');
            return;
        }

        setIsLoading(true);
        setError(null);
        setEditedImage(null);

        try {
            if (!aiRef.current) {
                aiRef.current = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
            }

            const base64ImageData = fileToBase64(originalImage);
            const mimeType = getMimeType(originalImage);

            const response = await aiRef.current.models.generateContent({
                model: 'gemini-2.5-flash-image',
                contents: {
                    parts: [
                        { inlineData: { data: base64ImageData, mimeType } },
                        { text: prompt },
                    ],
                },
                config: {
                    responseModalities: [Modality.IMAGE],
                },
            });

            let newImageFound = false;
            for (const part of response.candidates[0].content.parts) {
                if (part.inlineData) {
                    const base64ImageBytes: string = part.inlineData.data;
                    setEditedImage(`data:${part.inlineData.mimeType};base64,${base64ImageBytes}`);
                    newImageFound = true;
                    break;
                }
            }

            if (!newImageFound) {
                setError('Could not generate an image. Please try a different prompt.');
            }

        } catch (err: any) {
            console.error('API Error:', err);
            setError('Failed to generate image. ' + (err.message || 'Please check the console for details.'));
        } finally {
            setIsLoading(false);
        }
    };

    const triggerFileInput = () => {
        fileInputRef.current?.click();
    };

    return (
        <div className="flex flex-col gap-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Original Image */}
                <div className="flex flex-col items-center justify-center p-4 bg-gray-900/50 rounded-lg border-2 border-dashed border-gray-600 h-80">
                    {originalImage ? (
                        <img src={originalImage} alt="Original" className="max-h-full max-w-full object-contain rounded-md" />
                    ) : (
                        <div className="text-center">
                            <UploadIcon className="w-12 h-12 mx-auto text-gray-500" />
                            <p className="mt-2 text-gray-400">Upload an image to start</p>
                            <button onClick={triggerFileInput} className="mt-4 bg-purple-600 text-white px-4 py-2 rounded-md hover:bg-purple-700 transition">
                                Select Image
                            </button>
                        </div>
                    )}
                </div>
                {/* Edited Image */}
                <div className="flex flex-col items-center justify-center p-4 bg-gray-900/50 rounded-lg border-2 border-dashed border-gray-600 h-80">
                    {isLoading ? (
                        <div className="flex flex-col items-center gap-4">
                            <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-purple-400"></div>
                            <p className="text-gray-400">Meera is creating...</p>
                        </div>
                    ) : editedImage ? (
                        <img src={editedImage} alt="Edited" className="max-h-full max-w-full object-contain rounded-md" />
                    ) : (
                         <div className="text-center">
                            <WandIcon className="w-12 h-12 mx-auto text-gray-500" />
                            <p className="mt-2 text-gray-400">Your edited image will appear here</p>
                        </div>
                    )}
                </div>
            </div>

            <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                className="hidden"
                accept="image/png, image/jpeg, image/webp"
            />
            
            {error && <div className="text-red-400 bg-red-900/50 p-3 rounded-md text-center">{error}</div>}

            <div className="flex flex-col sm:flex-row gap-4">
                <input
                    type="text"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="e.g., Add a retro filter and a cat wearing sunglasses"
                    className="flex-grow bg-gray-700 border border-gray-600 text-white placeholder-gray-400 rounded-md p-3 focus:outline-none focus:ring-2 focus:ring-purple-500"
                    disabled={!originalImage || isLoading}
                />
                <button
                    onClick={handleGenerate}
                    disabled={!originalImage || !prompt || isLoading}
                    className="flex items-center justify-center gap-2 bg-purple-600 text-white font-semibold px-6 py-3 rounded-md hover:bg-purple-700 transition disabled:bg-gray-600 disabled:cursor-not-allowed"
                >
                    <WandIcon className="w-5 h-5" />
                    <span>{isLoading ? 'Generating...' : 'Generate'}</span>
                </button>
            </div>
        </div>
    );
};

export default ImageEditor;
