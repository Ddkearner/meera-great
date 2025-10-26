
import React, { useState } from 'react';
import Conversation from './components/Conversation';
import ImageEditor from './components/ImageEditor';
import { CameraIcon, MicIcon } from './components/Icons';

type View = 'conversation' | 'imageEditor';

const App: React.FC = () => {
  const [view, setView] = useState<View>('conversation');

  const navButtonClasses = (isActive: boolean) =>
    `flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-300 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-gray-900 focus:ring-purple-500 ${
      isActive
        ? 'bg-purple-600 text-white shadow-lg'
        : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
    }`;

  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 flex flex-col items-center p-4">
      <div className="w-full max-w-4xl mx-auto">
        <header className="text-center my-6">
          <h1 className="text-4xl md:text-5xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-pink-600">
            Meera AI Assistant
          </h1>
          <p className="text-gray-400 mt-2">
            Your personal assistant for conversations and image creation.
          </p>
        </header>

        <nav className="flex justify-center items-center gap-4 my-8">
          <button
            onClick={() => setView('conversation')}
            className={navButtonClasses(view === 'conversation')}
          >
            <MicIcon className="w-6 h-6" />
            <span className="font-semibold">Conversation</span>
          </button>
          <button
            onClick={() => setView('imageEditor')}
            className={navButtonClasses(view === 'imageEditor')}
          >
            <CameraIcon className="w-6 h-6" />
            <span className="font-semibold">Image Editor</span>
          </button>
        </nav>

        <main className="w-full bg-gray-800 rounded-2xl shadow-2xl p-4 sm:p-6 md:p-8">
          {view === 'conversation' ? <Conversation /> : <ImageEditor />}
        </main>
      </div>
      <footer className="text-center text-gray-500 mt-8 text-sm">
        <p>Powered by Gemini AI</p>
      </footer>
    </div>
  );
};

export default App;
