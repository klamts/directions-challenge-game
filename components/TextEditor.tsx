import React, { useState, useRef, useEffect } from 'react';
import { generateSpeech } from '../services/geminiService';

const TextFormatToolbox: React.FC<{ disabled: boolean }> = ({ disabled }) => {
    const [color, setColor] = useState('#000000');
    const [highlightColor, setHighlightColor] = useState('#ffffff');

    const applyFormat = (command: string, value: string | null = null) => {
        if (disabled) return;
        if (command === 'hiliteColor') {
             try {
                document.execCommand('styleWithCSS', false, 'true');
                document.execCommand(command, false, value);
                document.execCommand('styleWithCSS', false, 'false');
             } catch (e) {
                document.execCommand('backColor', false, value);
             }
        } else {
            document.execCommand(command, false, value);
        }
    };

    return (
        <div className={`flex items-center space-x-2 p-1 bg-gray-100 rounded-t-lg border-b border-gray-300 flex-wrap ${disabled ? 'opacity-50' : ''}`}>
            <button
                onClick={() => applyFormat('bold')}
                className="font-bold w-8 h-8 hover:bg-gray-200 rounded disabled:cursor-not-allowed"
                title="Bold"
                disabled={disabled}
                aria-label="Bold"
            >
                B
            </button>
            <button
                onClick={() => applyFormat('italic')}
                className="italic w-8 h-8 hover:bg-gray-200 rounded disabled:cursor-not-allowed"
                title="Italic"
                disabled={disabled}
                aria-label="Italic"
            >
                I
            </button>
            <button
                onClick={() => applyFormat('underline')}
                className="underline w-8 h-8 hover:bg-gray-200 rounded disabled:cursor-not-allowed"
                title="Underline"
                disabled={disabled}
                aria-label="Underline"
            >
                U
            </button>
            <div className="flex items-center" title="Text color">
                 <input
                    type="color"
                    value={color}
                    onChange={(e) => {
                        setColor(e.target.value);
                        applyFormat('foreColor', e.target.value);
                    }}
                    className="w-7 h-7 p-0 border-none bg-transparent cursor-pointer disabled:cursor-not-allowed"
                    disabled={disabled}
                    aria-label="Text color"
                />
            </div>
             <div className="flex items-center" title="Highlight color">
                <input
                    type="color"
                    value={highlightColor}
                    onChange={(e) => {
                        setHighlightColor(e.target.value);
                        applyFormat('hiliteColor', e.target.value);
                    }}
                    className="w-7 h-7 p-0 border-none bg-transparent cursor-pointer disabled:cursor-not-allowed"
                    disabled={disabled}
                    aria-label="Text highlight color"
                />
            </div>
        </div>
    );
};


const TextEditor: React.FC = () => {
    const editorRef = useRef<HTMLDivElement>(null);
    const [styleInstructions, setStyleInstructions] = useState('');
    const [isGenerating, setIsGenerating] = useState(false);
    const [generatedAudioUrl, setGeneratedAudioUrl] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    
    const getEditorContent = (): { html: string; text: string } => {
        const html = editorRef.current?.innerHTML || '';
        const text = editorRef.current?.innerText || '';
        return { html, text };
    };

    const b64toBlob = (b64Data: string, contentType = '', sliceSize = 512) => {
        const byteCharacters = atob(b64Data);
        const byteArrays = [];
        for (let offset = 0; offset < byteCharacters.length; offset += sliceSize) {
            const slice = byteCharacters.slice(offset, offset + sliceSize);
            const byteNumbers = new Array(slice.length);
            for (let i = 0; i < slice.length; i++) {
                byteNumbers[i] = slice.charCodeAt(i);
            }
            const byteArray = new Uint8Array(byteNumbers);
            byteArrays.push(byteArray);
        }
        return new Blob(byteArrays, { type: contentType });
    };
    
    useEffect(() => {
        return () => {
            if (generatedAudioUrl) {
                URL.revokeObjectURL(generatedAudioUrl);
            }
        };
    }, [generatedAudioUrl]);

    const handleGenerateSpeech = async () => {
        const { text } = getEditorContent();
        if (!text.trim() || isGenerating) return;

        setIsGenerating(true);
        setGeneratedAudioUrl(null);
        setError(null);

        try {
            const result = await generateSpeech(text, styleInstructions);
            if (result && result.audioContent) {
                const audioBlob = b64toBlob(result.audioContent, 'audio/mp3');
                const url = URL.createObjectURL(audioBlob);
                setGeneratedAudioUrl(url);
            } else {
                setError("Audio generation failed. The AI couldn't create audio for the provided text. This can happen with very short, long, or complex inputs. Try simplifying your text or adjusting the 'Style Instructions' and try again.");
            }
        } catch (e) {
            console.error(e);
            setError("An unexpected error occurred. Please check the console for details.");
        } finally {
            setIsGenerating(false);
        }
    };

    const handleSave = () => {
        if (!generatedAudioUrl) return;
        const a = document.createElement('a');
        
        const { text } = getEditorContent();
        const safeFilename = text.trim().split(/\s+/).slice(0, 5).join('_').replace(/[^a-z0-9_]/gi, '');
        const filename = (safeFilename || 'speech') + '.mp3';
        
        a.href = generatedAudioUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    };

    return (
        <div className="flex flex-col space-y-4 h-full">
            <div className="relative w-full border-2 border-gray-300 rounded-lg focus-within:ring-2 focus-within:ring-indigo-500 focus-within:border-indigo-500 transition duration-200">
                <TextFormatToolbox disabled={isGenerating} />
                 <div
                    ref={editorRef}
                    role="textbox"
                    aria-multiline="true"
                    contentEditable={!isGenerating}
                    className={`w-full h-48 p-3 rounded-b-lg outline-none overflow-y-auto ${isGenerating ? 'bg-gray-100 cursor-not-allowed' : ''}`}
                    data-placeholder="Start typing here..."
                />
            </div>

            <div>
                <label htmlFor="style-instructions" className="block text-sm font-medium text-gray-700">
                    Style Instructions
                </label>
                <input
                    type="text"
                    id="style-instructions"
                    value={styleInstructions}
                    onChange={e => setStyleInstructions(e.target.value)}
                    className="mt-1 block w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm placeholder-gray-400 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm"
                    placeholder="e.g., An energetic, upbeat voice"
                    disabled={isGenerating}
                />
            </div>
            
            {isGenerating && (
                 <div className="flex items-center justify-center space-x-2 py-4">
                    <div className="w-4 h-4 rounded-full animate-pulse bg-blue-400"></div>
                    <div className="w-4 h-4 rounded-full animate-pulse bg-blue-400" style={{ animationDelay: '0.2s' }}></div>
                    <div className="w-4 h-4 rounded-full animate-pulse bg-blue-400" style={{ animationDelay: '0.4s' }}></div>
                    <span className="ml-2 text-gray-500">Gemini is generating audio...</span>
                </div>
            )}
            
            {generatedAudioUrl && !isGenerating && (
                 <div className="py-2 animate-fade-in">
                    <audio controls src={generatedAudioUrl} className="w-full">
                        Your browser does not support the audio element.
                    </audio>
                </div>
            )}
            
            {error && <p className="text-sm text-red-600 text-center p-2 bg-red-50 rounded-md">{error}</p>}
            
             <div className="flex space-x-3 pt-4 border-t border-gray-200">
                <button
                    onClick={handleGenerateSpeech}
                    className="w-full py-2 px-4 bg-blue-600 text-white font-bold rounded-lg hover:bg-blue-700 transition-colors duration-300 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 shadow-lg disabled:bg-gray-400 disabled:cursor-not-allowed"
                    disabled={isGenerating}
                    aria-label="Generate speech from text"
                >
                    Generate Speech
                </button>
                <button
                    onClick={handleSave}
                    className="w-full py-2 px-4 bg-green-600 text-white font-bold rounded-lg hover:bg-green-700 transition-colors duration-300 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 shadow-lg disabled:bg-gray-400 disabled:cursor-not-allowed"
                    aria-label="Save generated audio as an MP3 file"
                    disabled={isGenerating || !generatedAudioUrl}
                >
                    Save Audio
                </button>
            </div>
        </div>
    );
};

export default TextEditor;