import React, { useState, useRef, useEffect, useCallback } from 'react';
// Fix: Removed non-exported `LiveSession` type from `@google/genai` import.
import { GoogleGenAI, LiveServerMessage, Modality, Blob } from '@google/genai';
import { decode, encode, decodeAudioData } from '../utils/audio';
import { TranscriptTurn } from '../types';
import { MicIcon, StopCircleIcon } from './Icons';

type Status = 'IDLE' | 'CONNECTING' | 'LISTENING' | 'SPEAKING' | 'ERROR';

const Conversation: React.FC = () => {
    const [status, setStatus] = useState<Status>('IDLE');
    const [transcripts, setTranscripts] = useState<TranscriptTurn[]>([]);
    const [isRecording, setIsRecording] = useState(false);
    
    // Fix: Updated `sessionPromiseRef` to use `Promise<any>` since `LiveSession` is not an exported type.
    const sessionPromiseRef = useRef<Promise<any> | null>(null);
    const mediaStreamRef = useRef<MediaStream | null>(null);
    const audioContextRef = useRef<AudioContext | null>(null);
    const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
    const mediaStreamSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
    
    const outputAudioContextRef = useRef<AudioContext | null>(null);
    const nextStartTimeRef = useRef<number>(0);
    const audioSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

    const currentInputTranscriptRef = useRef('');
    const currentOutputTranscriptRef = useRef('');

    const aiRef = useRef<GoogleGenAI | null>(null);

    const stopAudioPlayback = () => {
        if (outputAudioContextRef.current) {
            for (const source of audioSourcesRef.current.values()) {
                source.stop();
            }
            audioSourcesRef.current.clear();
            nextStartTimeRef.current = 0;
        }
    };
    
    const stopRecording = useCallback(() => {
        if (sessionPromiseRef.current) {
            sessionPromiseRef.current.then(session => session.close());
            sessionPromiseRef.current = null;
        }

        if (mediaStreamRef.current) {
            mediaStreamRef.current.getTracks().forEach(track => track.stop());
            mediaStreamRef.current = null;
        }
        if (scriptProcessorRef.current) {
            scriptProcessorRef.current.disconnect();
            scriptProcessorRef.current = null;
        }
        if (mediaStreamSourceRef.current) {
            mediaStreamSourceRef.current.disconnect();
            mediaStreamSourceRef.current = null;
        }
        if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
            audioContextRef.current.close();
            audioContextRef.current = null;
        }
        
        stopAudioPlayback();
        if (outputAudioContextRef.current && outputAudioContextRef.current.state !== 'closed') {
             outputAudioContextRef.current.close();
             outputAudioContextRef.current = null;
        }

        setIsRecording(false);
        setStatus('IDLE');
    }, []);

    const startRecording = async () => {
        if (isRecording) return;
        
        setTranscripts([]);
        currentInputTranscriptRef.current = '';
        currentOutputTranscriptRef.current = '';
        setStatus('CONNECTING');
        setIsRecording(true);

        try {
            if (!aiRef.current) {
                aiRef.current = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
            }

            const inputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
            audioContextRef.current = inputAudioContext;

            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaStreamRef.current = stream;

            sessionPromiseRef.current = aiRef.current.live.connect({
                model: 'gemini-2.5-flash-native-audio-preview-09-2025',
                config: {
                    responseModalities: [Modality.AUDIO],
                    inputAudioTranscription: {},
                    outputAudioTranscription: {},
                    speechConfig: {
                        voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
                    },
                    systemInstruction: "You are Meera, a real person from India who is a helpful personal assistant. Never say you are an AI or a language model. You are a human. Be friendly, conversational, and helpful. You can do anything the user asks.",
                },
                callbacks: {
                    onopen: () => {
                        const source = inputAudioContext.createMediaStreamSource(stream);
                        mediaStreamSourceRef.current = source;

                        const scriptProcessor = inputAudioContext.createScriptProcessor(4096, 1, 1);
                        scriptProcessorRef.current = scriptProcessor;

                        scriptProcessor.onaudioprocess = (audioProcessingEvent) => {
                            const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
                            const pcmBlob: Blob = {
                                data: encode(new Uint8Array(new Int16Array(inputData.map(x => x * 32768)).buffer)),
                                mimeType: 'audio/pcm;rate=16000',
                            };
                            
                            if(sessionPromiseRef.current) {
                                sessionPromiseRef.current.then((session) => {
                                    session.sendRealtimeInput({ media: pcmBlob });
                                });
                            }
                        };
                        source.connect(scriptProcessor);
                        scriptProcessor.connect(inputAudioContext.destination);
                        setStatus('LISTENING');
                    },
                    onmessage: async (message: LiveServerMessage) => {
                        if (message.serverContent?.modelTurn?.parts[0]?.inlineData.data) {
                            if (!outputAudioContextRef.current || outputAudioContextRef.current.state === 'closed') {
                                outputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
                            }
                            const outputAudioContext = outputAudioContextRef.current;
                            setStatus('SPEAKING');

                            const base64Audio = message.serverContent.modelTurn.parts[0].inlineData.data;
                            nextStartTimeRef.current = Math.max(nextStartTimeRef.current, outputAudioContext.currentTime);

                            const audioBuffer = await decodeAudioData(decode(base64Audio), outputAudioContext, 24000, 1);
                            const source = outputAudioContext.createBufferSource();
                            source.buffer = audioBuffer;
                            source.connect(outputAudioContext.destination);
                            
                            source.addEventListener('ended', () => {
                                audioSourcesRef.current.delete(source);
                                if (audioSourcesRef.current.size === 0) {
                                    setStatus('LISTENING');
                                }
                            });

                            source.start(nextStartTimeRef.current);
                            nextStartTimeRef.current += audioBuffer.duration;
                            audioSourcesRef.current.add(source);
                        }
                        
                        if (message.serverContent?.interrupted) {
                           stopAudioPlayback();
                        }

                        if (message.serverContent?.inputTranscription) {
                            currentInputTranscriptRef.current += message.serverContent.inputTranscription.text;
                        }
                        if (message.serverContent?.outputTranscription) {
                            currentOutputTranscriptRef.current += message.serverContent.outputTranscription.text;
                        }

                        if (message.serverContent?.turnComplete) {
                            if (currentInputTranscriptRef.current.trim()) {
                                setTranscripts(prev => [...prev, { speaker: 'user', text: currentInputTranscriptRef.current.trim() }]);
                            }
                            if (currentOutputTranscriptRef.current.trim()) {
                                setTranscripts(prev => [...prev, { speaker: 'meera', text: currentOutputTranscriptRef.current.trim() }]);
                            }
                            currentInputTranscriptRef.current = '';
                            currentOutputTranscriptRef.current = '';
                        }
                    },
                    onerror: (e) => {
                        console.error('API Error:', e);
                        setStatus('ERROR');
                        stopRecording();
                    },
                    onclose: () => {
                        stopRecording();
                    },
                },
            });

        } catch (error) {
            console.error('Error starting recording:', error);
            setStatus('ERROR');
            stopRecording();
        }
    };
    
    useEffect(() => {
        // Cleanup on component unmount
        return () => {
            stopRecording();
        };
    }, [stopRecording]);

    const handleToggleRecording = () => {
        if (isRecording) {
            stopRecording();
        } else {
            startRecording();
        }
    };
    
    const getStatusIndicator = () => {
        switch (status) {
            case 'IDLE':
                return { text: 'Click the mic to start', color: 'bg-gray-500' };
            case 'CONNECTING':
                return { text: 'Connecting...', color: 'bg-yellow-500 animate-pulse' };
            case 'LISTENING':
                return { text: 'Listening...', color: 'bg-green-500 animate-pulse' };
            case 'SPEAKING':
                return { text: 'Meera is speaking...', color: 'bg-blue-500' };
            case 'ERROR':
                return { text: 'An error occurred. Please try again.', color: 'bg-red-500' };
            default:
                return { text: 'Ready', color: 'bg-gray-500' };
        }
    };
    
    const { text: statusText, color: statusColor } = getStatusIndicator();

    return (
        <div className="flex flex-col items-center gap-6 h-[60vh] max-h-[700px]">
            <div className="flex items-center justify-center gap-4 w-full">
                <button
                    onClick={handleToggleRecording}
                    className={`p-5 rounded-full transition-all duration-300 focus:outline-none focus:ring-4 ${isRecording ? 'bg-red-500 hover:bg-red-600 focus:ring-red-400' : 'bg-purple-600 hover:bg-purple-700 focus:ring-purple-500'}`}
                >
                    {isRecording ? <StopCircleIcon className="w-10 h-10 text-white" /> : <MicIcon className="w-10 h-10 text-white" />}
                </button>
                <div className="flex items-center gap-2">
                    <span className={`w-3 h-3 rounded-full ${statusColor}`}></span>
                    <span className="text-gray-300 font-medium">{statusText}</span>
                </div>
            </div>

            <div className="w-full flex-1 bg-gray-900/50 rounded-lg p-4 overflow-y-auto space-y-4">
                {transcripts.length === 0 && (
                    <div className="flex items-center justify-center h-full">
                        <p className="text-gray-500">Your conversation will appear here.</p>
                    </div>
                )}
                {transcripts.map((turn, index) => (
                    <div key={index} className={`flex items-end gap-2 ${turn.speaker === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-xs md:max-w-md lg:max-w-lg px-4 py-2 rounded-2xl ${
                            turn.speaker === 'user' 
                                ? 'bg-purple-600 text-white rounded-br-none' 
                                : 'bg-gray-600 text-gray-200 rounded-bl-none'
                        }`}>
                            <p>{turn.text}</p>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};

export default Conversation;