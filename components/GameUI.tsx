

import React, { useState, useEffect, useRef } from 'react';
import { GameState, DialogueState, MoveResponse, GuessingGameState, DirectionStep, PronunciationAnalysis, WordAnalysis, PronunciationTask } from '../types';
import { TOOLTIP_DEFINITIONS, MAP_DATA_FOR_AI } from '../constants';
import TextEditor from './TextEditor';

type ActiveMode = 'explorer' | 'dialogue' | 'guessing' | 'guide' | 'pronunciation' | 'textEditor';

interface GameUIProps {
    gameState: GameState;
    activeMode: ActiveMode;
    userInput: string;
    setUserInput: (input: string) => void;
    handleSubmit: () => void;
    handleConfirmMove: () => void;
    handleCancelMove: () => void;
    handleResetCharacter: () => void;
    feedback: MoveResponse | null;
    showIntersectionLabels: boolean;
    setShowIntersectionLabels: (show: boolean) => void;
    isEasyMode: boolean;
    setIsEasyMode: (isEasy: boolean) => void;
    isAudioMode: boolean;
    setIsAudioMode: (isAudio: boolean) => void;
    isSlowMode: boolean;
    setIsSlowMode: (isSlow: boolean) => void;
    isListening: boolean;
    toggleListening: () => void;
    tasks: string[];
    currentTaskIndex: number;
    dialogueState: DialogueState;
    toggleDialogueMode: (enabled: boolean) => void;
    startNewDialogueQuestion: () => void;
    dialogueChoices: string[];
    handleDialogueChoice: (choice: string) => void;
    guessingGameState: GuessingGameState;
    guessingChoices: string[];
    toggleGuessingGameMode: (enabled: boolean) => void;
    startNewGuessingGameQuestion: () => void;
    speak: (text: string) => void;
    AUDIO_URLS: Record<string, string>;
    DIRECTIONS_GUIDE_DATA: Record<string, DirectionStep[]>;
    guideTaskIndex: number;
    guideStepIndex: number;
    toggleDirectionsGuideMode: (enabled: boolean) => void;
    handleNextGuideTask: () => void;
    handleGuideStepChange: (newIndex: number) => void;
    handleNextExplorerTask: () => void;
    handlePreviousExplorerTask: () => void;
    handleSkipExplorerTask: () => void;
    playAudioUrl: (url: string) => void;
    // Pronunciation Mode props
    pronunciationTasks: PronunciationTask[];
    pronunciationAnalysis: PronunciationAnalysis | null;
    pronunciationTarget: { taskIndex: number, sentenceIndex: number } | null,
    handleStartPronunciationPractice: (taskIndex: number, sentenceIndex: number) => void;
    togglePronunciationMode: (enabled: boolean) => void;
    toggleTextEditorMode: (enabled: boolean) => void;
    tooltipLanguage: 'en' | 'vi';
    setTooltipLanguage: (lang: 'en' | 'vi') => void;
    lastRecordingUrl: string | null;
    pendingAnalysisItem: { taskIndex: number, sentenceIndex: number, userTranscript: string, audioUrl: string } | null;
    triggerPronunciationAnalysis: () => void;
    resetToExplorerMode: () => void;
}

const LoadingSpinner: React.FC = () => (
    <div className="flex items-center justify-center space-x-2">
        <div className="w-4 h-4 rounded-full animate-pulse bg-blue-400"></div>
        <div className="w-4 h-4 rounded-full animate-pulse bg-blue-400" style={{ animationDelay: '0.2s' }}></div>
        <div className="w-4 h-4 rounded-full animate-pulse bg-blue-400" style={{ animationDelay: '0.4s' }}></div>
        <span className="ml-2 text-gray-500">Thinking...</span>
    </div>
);

const ToggleSwitch: React.FC<{ isChecked: boolean, onChange: (checked: boolean) => void, label: string, disabled?: boolean }> = ({ isChecked, onChange, label, disabled = false }) => (
    <div className="flex items-center justify-between w-full">
        <div className={`font-medium ${disabled ? 'text-gray-400' : 'text-gray-700'}`}>
            {label}
        </div>
        <label htmlFor={label.replace(/\s+/g, '-').toLowerCase()} className={`flex items-center ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
            <div className="relative">
                <input
                    id={label.replace(/\s+/g, '-').toLowerCase()}
                    type="checkbox"
                    className="sr-only"
                    checked={isChecked}
                    onChange={(e) => !disabled && onChange(e.target.checked)}
                    disabled={disabled}
                />
                <div className={`block w-14 h-8 rounded-full ${disabled ? 'bg-gray-200' : (isChecked ? 'bg-indigo-600' : 'bg-gray-300')}`}></div>
                <div className={`dot absolute left-1 top-1 bg-white w-6 h-6 rounded-full transition-transform ${isChecked ? 'translate-x-full' : ''} ${disabled ? '!bg-gray-100' : ''}`}></div>
            </div>
        </label>
    </div>
);

const SpeakerIcon: React.FC<{ onClick: (event: React.MouseEvent) => void }> = ({ onClick }) => (
    <svg 
        onClick={onClick}
        xmlns="http://www.w3.org/2000/svg" 
        className="h-6 w-6 inline-block ml-2 text-blue-500 hover:text-blue-700 cursor-pointer flex-shrink-0" 
        fill="none" 
        viewBox="0 0 24 24" 
        stroke="currentColor"
        strokeWidth={2}
    >
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
    </svg>
);

const MicIcon: React.FC<{ onClick: () => void; isListening: boolean; }> = ({ onClick, isListening }) => (
     <button
        onClick={onClick}
        title="Record Answer"
        disabled={isListening}
        className={`p-2 ml-2 text-white font-bold rounded-full transition-all duration-300 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-offset-2 shadow-sm inline-flex items-center justify-center flex-shrink-0 ${isListening ? 'bg-red-500 hover:bg-red-600 focus:ring-red-400 animate-pulse' : 'bg-blue-500 hover:bg-blue-600 focus:ring-blue-400'}`}
    >
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v2a3 3 0 01-3 3z" />
        </svg>
    </button>
);

const getWordColor = (score: number) => {
    if (score > 85) return 'text-green-600';
    if (score > 60) return 'text-yellow-600';
    return 'text-red-600';
};

const PronunciationFeedbackDisplay: React.FC<{ 
    result: PronunciationAnalysis;
    userAudioUrl: string | null;
    onPlayUserAudio: () => void;
}> = ({ result, userAudioUrl, onPlayUserAudio }) => {
    const [isExpanded, setIsExpanded] = useState(true); // Default to open

    if (!result) return null;

    return (
        <div className="mt-2 p-3 rounded-lg bg-gray-50 border border-gray-200">
             <div className="flex justify-between items-center">
                <p className="font-bold text-sm text-gray-700">
                    AI Score: <span className={`font-extrabold ${getWordColor(result.overallScore)}`}>{result.overallScore}/100</span>
                </p>
                <button
                    onClick={() => setIsExpanded(!isExpanded)}
                    className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold px-2 py-1 rounded hover:bg-indigo-50"
                >
                    {isExpanded ? '[Hide Full Feedback]' : '[Show Full Feedback]'}
                </button>
            </div>
            
            {isExpanded && (
                <div className="mt-2 border-t border-gray-200 pt-2">
                    <div className="flex items-center mb-2">
                        <p className="text-sm text-gray-600 italic flex-grow">{result.feedback}</p>
                        {userAudioUrl && (
                             <button
                                onClick={onPlayUserAudio}
                                title="Listen to your recording"
                                className="p-1 ml-2 rounded-full hover:bg-gray-200 transition-colors flex-shrink-0"
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                </svg>
                            </button>
                        )}
                    </div>

                    <div className="flex flex-col items-start gap-y-0.5">
                        {result.wordAnalysis.map((word, index) => (
                            <div key={index} className="flex items-center gap-x-2">
                                <span className={`font-medium text-base relative group ${getWordColor(word.score)}`}>
                                    {word.word}
                                </span>
                                {word.phoneticFeedback && (
                                     <span className="text-xs text-red-500 italic"> - {word.phoneticFeedback}</span>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

const Tooltip: React.FC<{ children: React.ReactNode; content: string }> = ({ children, content }) => (
    <span className="relative group border-b-2 border-dotted border-blue-500 cursor-help">
        {children}
        <div className="absolute bottom-full mb-2 w-64 hidden group-hover:block px-3 py-2 bg-gray-800 text-white text-sm rounded-lg shadow-lg transition-opacity duration-300 z-50 pointer-events-none">
            {content}
        </div>
    </span>
);

const InteractiveText: React.FC<{ text: string, tooltipLanguage: 'en' | 'vi' }> = ({ text, tooltipLanguage }) => {
    const parts = [];
    let lastIndex = 0;
    let key = 0;

    const allMatches = [];
    TOOLTIP_DEFINITIONS.forEach(def => {
        const regex = new RegExp(def.regex.source, 'gi'); 
        let match;
        while ((match = regex.exec(text)) !== null) {
            allMatches.push({
                index: match.index,
                text: match[0],
                explanation: def.explanation
            });
        }
    });

    allMatches.sort((a, b) => a.index - b.index);

    const uniqueMatches = [];
    let currentEnd = -1;
    for (const match of allMatches) {
        if (match.index > currentEnd) {
            uniqueMatches.push(match);
            currentEnd = match.index + match.text.length;
        }
    }

    uniqueMatches.forEach(match => {
        if (match.index > lastIndex) {
            parts.push(<span key={key++}>{text.substring(lastIndex, match.index)}</span>);
        }
        const explanationText = match.explanation[tooltipLanguage];
        parts.push(
            <Tooltip key={key++} content={explanationText}>
                {match.text}
            </Tooltip>
        );
        lastIndex = match.index + match.text.length;
    });

    if (lastIndex < text.length) {
        parts.push(<span key={key++}>{text.substring(lastIndex)}</span>);
    }

    return <p className="flex-grow text-gray-800 leading-relaxed">{parts.length > 0 ? parts : text}</p>;
};

const TextFormatToolbox: React.FC<{ disabled: boolean }> = ({ disabled }) => {
    const [color, setColor] = useState('#000000');

    const applyFormat = (command: string, value: string | null = null) => {
        if (disabled) return;
        document.execCommand(command, false, value);
    };

    return (
        <div className={`flex items-center space-x-2 p-1 bg-gray-100 rounded-t-lg border-b border-gray-300 ${disabled ? 'opacity-50' : ''}`}>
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
            <input
                type="color"
                value={color}
                onChange={(e) => {
                    setColor(e.target.value);
                    applyFormat('foreColor', e.target.value);
                }}
                className="w-7 h-7 p-0 border-none bg-transparent cursor-pointer disabled:cursor-not-allowed"
                title="Select text color"
                disabled={disabled}
                aria-label="Text color"
            />
        </div>
    );
};

const FormattedQuestionText: React.FC<{ text: string }> = ({ text }) => {
    // Rules for styling the question text
    const rules: { [key: string]: string } = {
        'how': 'text-red-500 bg-yellow-200 rounded px-1',
        'can': 'text-red-500',
        'get to': 'text-orange-500',
    };

    // Create a regex to match keywords/phrases, case-insensitive, prioritizing longer ones.
    const regex = new RegExp(`\\b(${Object.keys(rules).sort((a, b) => b.length - a.length).join('|')})\\b`, 'gi');
    
    const parts = text.split(regex);
    
    return (
        <p className="text-xl font-semibold text-indigo-600 flex items-center justify-center">
            {parts.map((part, index) => {
                const lowerPart = part?.toLowerCase();
                if (part && rules[lowerPart]) {
                    // This is a keyword, apply its specific style.
                    return <span key={index} className={rules[lowerPart]}>{part}</span>;
                }
                // This is a regular text part, it will inherit the indigo color from the parent <p>.
                return part;
            })}
        </p>
    );
};

const FormattedDirectionText: React.FC<{ text: string }> = ({ text }) => {
    // Dynamically get street names for bolding
    const streetNames = [...MAP_DATA_FOR_AI.streets.horizontal, ...MAP_DATA_FOR_AI.streets.vertical]
        .map(s => s.name.toLowerCase())
        .filter((value, index, self) => self.indexOf(value) === index); // Unique names

    const baseRules: { [key: string]: string } = {
        'the mall': 'font-bold',
        'the swimming pool': 'font-bold',
        'the book store': 'font-bold',
        'next to': 'font-bold text-orange-500',
        'the corner of': 'font-bold text-orange-500',
        'left': 'font-bold text-red-500',
        'right': 'font-bold text-red-500',
        'straight': 'font-bold text-red-500',
        'go': 'text-red-500',
        'turn': 'text-red-500',
        'on': 'font-bold text-yellow-500',
        'and': 'font-bold text-orange-500',
        "it's": 'font-bold',
        'street': 'underline', 
        'avenue': 'underline',
    };
    
    // Add street names to rules dynamically for bolding
    const dynamicRules = streetNames.reduce((acc, name) => {
        acc[name] = 'font-bold';
        return acc;
    }, baseRules);


    // Create a regex that matches any of the keywords or phrases case-insensitively, prioritizing longer ones.
    const regex = new RegExp(`\\b(${Object.keys(dynamicRules).sort((a, b) => b.length - a.length).join('|')})\\b`, 'gi');
    
    const parts = text.split(regex);
    
    return (
        <span className="flex-grow">
            {parts.map((part, index) => {
                if (part && dynamicRules[part.toLowerCase()]) {
                    return <span key={index} className={dynamicRules[part.toLowerCase()]}>{part}</span>;
                }
                return part;
            })}
        </span>
    );
};

const MainActionButtons: React.FC<{
    isInputDisabled: boolean;
    isListening: boolean;
    userInput: string;
    allTasksCompleted?: boolean;
    isFeedbackState?: boolean;
    handleSubmit: () => void;
    toggleListening: () => void;
    handleResetCharacter: () => void;
    submitText: string;
}> = ({ isInputDisabled, isListening, userInput, handleSubmit, toggleListening, handleResetCharacter, submitText, allTasksCompleted, isFeedbackState }) => (
    <div className="flex items-center space-x-3">
        <button
            onClick={handleSubmit}
            disabled={isInputDisabled || userInput.replace(/<[^>]*>?/gm, '').trim() === '' || allTasksCompleted}
            className="flex-grow py-3 bg-indigo-600 text-white font-bold rounded-lg hover:bg-indigo-700 transition-colors duration-300 disabled:bg-gray-400 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 shadow-lg"
        >
            {submitText}
        </button>
        <button
            onClick={toggleListening}
            title="Use Voice Command"
            disabled={isInputDisabled || isListening || allTasksCompleted || isFeedbackState}
            className={`flex-shrink-0 p-3 text-white font-bold rounded-lg transition-colors duration-300 disabled:bg-gray-400 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-offset-2 shadow-lg ${isListening ? 'bg-red-600 hover:bg-red-700 focus:ring-red-500 animate-pulse' : 'bg-blue-500 hover:bg-blue-600 focus:ring-blue-500'}`}
        >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v2a3 3 0 01-3 3z" />
            </svg>
        </button>
        <button
            onClick={handleResetCharacter}
            title="Reset Character & Tasks"
            disabled={isInputDisabled}
            className="flex-shrink-0 p-3 bg-gray-500 text-white font-bold rounded-lg hover:bg-gray-600 transition-colors duration-300 disabled:bg-gray-400 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 shadow-lg"
        >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h5M20 20v-5h-5M4 4l16 16" />
            </svg>
        </button>
    </div>
);

const TaskNavigationBar: React.FC<{
    title: string;
    onPrevious: () => void;
    onNext: () => void;
    isPreviousDisabled: boolean;
    isNextDisabled?: boolean;
}> = ({ title, onPrevious, onNext, isPreviousDisabled, isNextDisabled }) => (
    <div className="flex justify-between items-center">
        <button
            onClick={onPrevious}
            className="text-sm py-1 px-3 bg-gray-300 text-gray-800 font-semibold rounded-full hover:bg-gray-400 transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed"
            title="Previous Task"
            disabled={isPreviousDisabled}
        >
            &larr; Previous
        </button>
        <p className="text-gray-600 font-medium">{title}</p>
        <button
            onClick={onNext}
            className="text-sm py-1 px-3 bg-gray-300 text-gray-800 font-semibold rounded-full hover:bg-gray-400 transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed"
            title="Next Task"
            disabled={isNextDisabled}
        >
            Next &rarr;
        </button>
    </div>
);

const GameUI: React.FC<GameUIProps> = ({ 
    gameState, activeMode, userInput, setUserInput, handleSubmit, handleConfirmMove, handleCancelMove, handleResetCharacter, feedback, 
    showIntersectionLabels, setShowIntersectionLabels, isEasyMode, setIsEasyMode, isAudioMode, setIsAudioMode, isSlowMode, setIsSlowMode,
    isListening, toggleListening, tasks, currentTaskIndex, 
    dialogueState, toggleDialogueMode, startNewDialogueQuestion, dialogueChoices, handleDialogueChoice,
    guessingGameState, guessingChoices, toggleGuessingGameMode, startNewGuessingGameQuestion, 
    speak, AUDIO_URLS,
    DIRECTIONS_GUIDE_DATA, guideTaskIndex, guideStepIndex, toggleDirectionsGuideMode, handleNextGuideTask, handleGuideStepChange, handleNextExplorerTask, handlePreviousExplorerTask, handleSkipExplorerTask, playAudioUrl,
    pronunciationTasks, pronunciationAnalysis, pronunciationTarget, handleStartPronunciationPractice, togglePronunciationMode, toggleTextEditorMode,
    tooltipLanguage, setTooltipLanguage, lastRecordingUrl, pendingAnalysisItem, triggerPronunciationAnalysis, resetToExplorerMode
}) => {
    const isInputDisabled = ![GameState.Playing, GameState.Dialogue, GameState.GuessingGame].includes(gameState);
    const currentTaskName = tasks[currentTaskIndex];
    const allTasksCompleted = gameState === GameState.AllTasksDone;
    const isTextEditorMode = activeMode === 'textEditor';
    const isPronunciationMode = activeMode === 'pronunciation';
    const isDirectionsGuideMode = activeMode === 'guide';
    const isDialogueMode = activeMode === 'dialogue';
    const isGuessingGameMode = activeMode === 'guessing';
    const editorRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        // When userInput is changed programmatically (e.g., cleared or from voice),
        // update the editor's content. This avoids interfering with manual typing.
        if (editorRef.current && userInput !== editorRef.current.innerHTML) {
            editorRef.current.innerHTML = userInput;
        }
    }, [userInput]);

    const getPlaceholder = () => {
        if (isDialogueMode) {
             switch(dialogueState) {
                case DialogueState.AwaitingHelpOffer:
                    return "Try: Yes, of course. How can I help?";
                case DialogueState.AwaitingDescription:
                    return "Choose an option or type/speak your answer...";
                default:
                    return "Say something...";
            }
        }
        if (isGuessingGameMode) {
            return "Use your voice to guess the place...";
        }
        if (currentTaskName) {
            return `Try giving directions to the ${currentTaskName}...`;
        }
        return "Explore freely!";
    }
    
    const getTitle = () => {
        if(isDialogueMode) return "Dialogue Practice";
        if(isGuessingGameMode) return "Guess the Place";
        if(isDirectionsGuideMode) return "Directions Guide";
        if(isPronunciationMode) return "Pronunciation Practice";
        if(allTasksCompleted) return "Challenge Complete!";
        return "Explorer Challenge";
    }

    const isFeedbackState = (isDialogueMode && dialogueState === DialogueState.AnswerFeedback) || (isGuessingGameMode && guessingGameState === GuessingGameState.AnswerFeedback);
    
    const promptText = feedback?.feedback;
    const hasAudioForFeedback = promptText && isAudioMode && AUDIO_URLS[promptText];

    const explorerPromptText = `How can I get to the ${currentTaskName}?`;
    const hasAudioForExplorer = isAudioMode && AUDIO_URLS[explorerPromptText];

    const guideLandmarkName = tasks[guideTaskIndex];
    const guideDirections = DIRECTIONS_GUIDE_DATA[guideLandmarkName];

    return (
        <div className="w-full lg:max-w-xl bg-white p-6 rounded-2xl shadow-2xl flex flex-col space-y-4">
            <h2 className="text-2xl font-bold text-gray-800 text-center">
                {isTextEditorMode ? 'Text-to-Speech Editor' : getTitle()}
            </h2>
            
            <div className="flex-grow flex flex-col space-y-4">
                {isTextEditorMode ? (
                    <TextEditor />
                ) : (
                 <>
                    {isPronunciationMode ? (
                    <>
                    <div className="flex justify-end items-center -mb-2">
                         <span className="text-sm font-medium text-gray-600 mr-2">Vietnamese Tooltips</span>
                         <label htmlFor="tooltip-lang" className="flex items-center cursor-pointer">
                            <div className="relative">
                                <input
                                    id="tooltip-lang"
                                    type="checkbox"
                                    className="sr-only"
                                    checked={tooltipLanguage === 'vi'}
                                    onChange={(e) => setTooltipLanguage(e.target.checked ? 'vi' : 'en')}
                                />
                                <div className="block bg-gray-300 w-10 h-6 rounded-full"></div>
                                <div className={`dot absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition-transform ${tooltipLanguage === 'vi' ? 'translate-x-full bg-indigo-600' : ''}`}></div>
                            </div>
                        </label>
                    </div>
                    <div className="bg-gray-50 p-3 rounded-lg space-y-2 max-h-[400px] overflow-y-auto">
                        {pronunciationTasks.map((task, taskIndex) => {
                             if (task.type === 'title') {
                                return <h3 key={taskIndex} className="text-lg font-bold text-gray-600 mt-4 first:mt-0 pt-2 border-t-2 border-gray-200 first:border-t-0">{task.question}</h3>;
                            }
                            return (
                                <details key={taskIndex} className="bg-white p-3 rounded-lg shadow-sm border border-gray-200" open>
                                    <summary className="font-semibold text-indigo-700 cursor-pointer flex justify-between items-center">
                                        {task.question}
                                        {isAudioMode && (
                                            <SpeakerIcon onClick={(e) => { e.preventDefault(); speak(task.question); }} />
                                        )}
                                    </summary>
                                    <ul className="mt-3 space-y-4 pl-2 border-l-2 border-indigo-100">
                                        {task.answerSentences?.map((sentence, sentenceIndex) => {
                                            const isCurrentTarget = pronunciationTarget?.taskIndex === taskIndex && pronunciationTarget.sentenceIndex === sentenceIndex;
                                            const isPending = pendingAnalysisItem?.taskIndex === taskIndex && pendingAnalysisItem.sentenceIndex === sentenceIndex;
                                            const analysisToShow = isCurrentTarget && pronunciationAnalysis;
                                            const isThisSentenceLoading = isCurrentTarget && gameState === GameState.Loading && !analysisToShow;
                                            
                                            return (
                                                <li key={sentenceIndex} className="flex flex-col">
                                                    <div className="flex items-center">
                                                        <InteractiveText text={sentence.text} tooltipLanguage={tooltipLanguage} />
                                                        {isAudioMode && <SpeakerIcon onClick={(e) => playAudioUrl(sentence.audioUrl)} />}
                                                        {isAudioMode && <MicIcon onClick={() => handleStartPronunciationPractice(taskIndex, sentenceIndex)} isListening={isListening && isCurrentTarget && !isPending} />}
                                                    </div>
                                                    
                                                    {isThisSentenceLoading && <div className="mt-2"><LoadingSpinner/></div>}
    
                                                    {isPending && !analysisToShow && (
                                                        <div className="mt-2 flex items-center gap-2 animate-fade-in">
                                                            <button onClick={() => playAudioUrl(pendingAnalysisItem!.audioUrl)} className="text-sm py-1 px-3 bg-blue-100 text-blue-700 font-semibold rounded-full hover:bg-blue-200 transition">
                                                                Listen to Your Recording
                                                            </button>
                                                            <button onClick={triggerPronunciationAnalysis} className="text-sm py-1 px-3 bg-indigo-100 text-indigo-700 font-semibold rounded-full hover:bg-indigo-200 transition">
                                                                Analyze Pronunciation
                                                            </button>
                                                        </div>
                                                    )}
    
                                                    {analysisToShow && gameState !== GameState.Loading && (
                                                        <PronunciationFeedbackDisplay
                                                            result={pronunciationAnalysis}
                                                            userAudioUrl={lastRecordingUrl}
                                                            onPlayUserAudio={() => playAudioUrl(lastRecordingUrl!)}
                                                        />
                                                    )}
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </details>
                            )
                        })}
                    </div>
                    </>
                ) : isDirectionsGuideMode ? (
                    <div className="bg-gray-100 p-4 rounded-lg">
                        <FormattedQuestionText text={`How can I get to the ${guideLandmarkName}?`} />
                        <ul className="space-y-2">
                            {guideDirections?.map((step, index) => (
                                <li key={index} className={`flex items-center text-gray-700 font-medium p-2 rounded-md shadow-sm transition-all duration-300 ${index === guideStepIndex ? 'bg-indigo-100 ring-2 ring-indigo-400' : 'bg-white'}`}>
                                    <FormattedDirectionText text={step.text} />
                                    {isAudioMode && (
                                        <SpeakerIcon onClick={(e) => playAudioUrl(step.audioUrl)} />
                                    )}
                                </li>
                            ))}
                        </ul>
                    </div>
                ) : (isDialogueMode || isGuessingGameMode) ? (
                    <div className="bg-gray-100 p-4 rounded-lg text-center min-h-[100px] flex flex-col justify-center space-y-2">
                         <TaskNavigationBar 
                             title={isDialogueMode ? "Dialogue" : "Guessing Game"}
                             onPrevious={() => {}} // No previous for random questions
                             onNext={isDialogueMode ? startNewDialogueQuestion : startNewGuessingGameQuestion}
                             isPreviousDisabled={true}
                         />
                        <p className="text-xl font-semibold text-indigo-600 flex items-center justify-center">
                            <span>{promptText || "Let's play!"}</span>
                            {hasAudioForFeedback && <SpeakerIcon onClick={(e) => speak(promptText!)} />}
                        </p>
                    </div>
                ) : allTasksCompleted ? (
                     <div className="bg-green-100 p-4 rounded-lg text-center text-green-800">
                        <p className="text-xl font-semibold">You did it!</p>
                        <p>You've successfully navigated to all the locations.</p>
                     </div>
                ) : (
                    <div className="bg-gray-100 p-4 rounded-lg text-center space-y-2">
                        <TaskNavigationBar 
                             title={`Task ${currentTaskIndex + 1} of ${tasks.length}`}
                             onPrevious={handlePreviousExplorerTask}
                             onNext={handleSkipExplorerTask}
                             isPreviousDisabled={currentTaskIndex === 0}
                         />
                         <p className="text-xl font-semibold text-indigo-600 flex items-center justify-center">
                            <span>{explorerPromptText}</span>
                            {hasAudioForExplorer && <SpeakerIcon onClick={(e) => speak(explorerPromptText)} />}
                        </p>
                    </div>
                )}
    
                {isGuessingGameMode && guessingGameState === GuessingGameState.Asking && guessingChoices.length > 0 && (
                    <div className="w-full grid grid-cols-1 gap-2 animate-fade-in py-3 border-t border-b border-gray-200">
                        <p className="text-sm font-bold text-center text-gray-500 mb-1">HINTS</p>
                        {guessingChoices.map((choice, index) => (
                            <div key={index} className="w-full text-center p-2 bg-gray-200 rounded-lg text-gray-600 font-medium">
                                {choice}
                            </div>
                        ))}
                    </div>
                )}

                {!isDirectionsGuideMode && !isPronunciationMode && (
                    <>
                    <div className="relative w-full border-2 border-gray-300 rounded-lg focus-within:ring-2 focus-within:ring-indigo-500 focus-within:border-indigo-500 transition duration-200">
                        <TextFormatToolbox disabled={isInputDisabled || isFeedbackState} />
                        {userInput.replace(/<[^>]*>?/gm, '').trim() === '' && (
                            <div className="absolute top-[52px] left-3 text-gray-500 pointer-events-none select-none">
                                {getPlaceholder()}
                            </div>
                        )}
                        <div
                            ref={editorRef}
                            role="textbox"
                            aria-multiline="true"
                            contentEditable={!isInputDisabled && !isFeedbackState}
                            onInput={e => setUserInput(e.currentTarget.innerHTML)}
                            className="w-full h-24 p-3 rounded-b-lg outline-none overflow-y-auto"
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey && !isInputDisabled && !isFeedbackState) {
                                    e.preventDefault();
                                    handleSubmit();
                                }
                            }}
                        />
                    </div>

                    {isDialogueMode && dialogueState === DialogueState.AwaitingDescription && dialogueChoices.length > 0 && (
                        <div className="w-full grid grid-cols-1 gap-3 animate-fade-in pt-3 border-t border-gray-200">
                            {dialogueChoices.map((choice, index) => (
                                <button
                                    key={index}
                                    onClick={() => handleDialogueChoice(choice)}
                                    className="w-full text-left p-3 bg-white rounded-lg border-2 border-gray-300 hover:bg-indigo-50 hover:border-indigo-400 transition duration-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium text-gray-700"
                                >
                                    {choice}
                                </button>
                            ))}
                        </div>
                    )}
                    
                    {gameState === GameState.Loading && <LoadingSpinner />}
                    
                    {isFeedbackState && feedback && (
                         <div className={`p-4 rounded-lg text-center ${feedback.moveSuccessful ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                            <p className="font-bold">{feedback.feedback}</p>
                         </div>
                    )}
                    </>
                )}
                
                {!isDialogueMode && !isGuessingGameMode && !isDirectionsGuideMode && !isPronunciationMode && (gameState === GameState.TaskComplete || gameState === GameState.AllTasksDone) && feedback && (
                     <div className="p-4 rounded-lg text-center bg-green-100 text-green-800">
                        <p className="font-bold">{feedback.feedback}</p>
                     </div>
                )}
    
                {!isDialogueMode && !isGuessingGameMode && !isDirectionsGuideMode && !isPronunciationMode && (gameState === GameState.Moving || gameState === GameState.PreviewingMove || (gameState === GameState.Feedback && feedback?.highlight)) && feedback && (
                     <div className="p-4 rounded-lg text-center bg-blue-100 text-blue-800">
                        <p className="font-bold">{feedback.feedback}</p>
                     </div>
                )}
    
                {!isDialogueMode && !isGuessingGameMode && !isDirectionsGuideMode && !isPronunciationMode && gameState === GameState.Feedback && feedback && !feedback.highlight && !feedback.feedback.startsWith("How can I get to the") && (
                     <div className={`p-4 rounded-lg text-center bg-red-100 text-red-800`}>
                        <p className="font-bold">Hmm... let's try that again. 🤔</p>
                        <p>{feedback.feedback}</p>
                     </div>
                )}
                
                <div className="flex flex-col space-y-3">
                     {isDirectionsGuideMode ? (
                         <div className="flex flex-col space-y-3">
                            <div className="flex space-x-3">
                                <button
                                    onClick={() => handleGuideStepChange(guideStepIndex - 1)}
                                    disabled={guideStepIndex === 0}
                                    className="w-full py-3 bg-gray-500 text-white font-bold rounded-lg hover:bg-gray-600 transition-colors duration-300 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 shadow-lg disabled:bg-gray-300 disabled:cursor-not-allowed"
                                >
                                    &larr; Previous Step
                                </button>
                                <button
                                    onClick={() => handleGuideStepChange(guideStepIndex + 1)}
                                    disabled={!guideDirections || guideStepIndex === guideDirections.length - 1}
                                    className="w-full py-3 bg-indigo-600 text-white font-bold rounded-lg hover:bg-indigo-700 transition-colors duration-300 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 shadow-lg disabled:bg-gray-300 disabled:cursor-not-allowed"
                                >
                                    Next Step &rarr;
                                </button>
                            </div>
                            <button
                                onClick={handleNextGuideTask}
                                className="w-full py-3 bg-teal-600 text-white font-bold rounded-lg hover:bg-teal-700 transition-colors duration-300 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-teal-500 shadow-lg"
                            >
                                Next Landmark
                            </button>
                         </div>
                     ) : isPronunciationMode ? (
                         <p className="text-center text-sm text-gray-500">Select a question above and use the mic to start practicing.</p>
                     ) : isDialogueMode || isGuessingGameMode ? (
                         isFeedbackState ? (
                              <div className="flex space-x-3">
                                <button
                                    onClick={isDialogueMode ? startNewDialogueQuestion : startNewGuessingGameQuestion}
                                    className="w-full py-3 bg-purple-600 text-white font-bold rounded-lg hover:bg-purple-700 transition-colors duration-300 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-purple-500 shadow-lg"
                                >
                                    Next Question
                                </button>
                            </div>
                         ) : (
                            <MainActionButtons
                                isInputDisabled={isInputDisabled}
                                isListening={isListening}
                                userInput={userInput}
                                handleSubmit={handleSubmit}
                                toggleListening={toggleListening}
                                handleResetCharacter={handleResetCharacter}
                                submitText={isGuessingGameMode ? 'Guess' : 'Answer'}
                                isFeedbackState={isFeedbackState}
                            />
                         )
                    ) : gameState === GameState.PreviewingMove ? (
                        <div className="flex space-x-3">
                            <button
                                onClick={handleConfirmMove}
                                className="w-full py-3 bg-indigo-600 text-white font-bold rounded-lg hover:bg-indigo-700 transition-colors duration-300 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 shadow-lg"
                            >
                                Confirm Move
                            </button>
                            <button
                                onClick={handleCancelMove}
                                className="w-full py-3 bg-gray-500 text-white font-bold rounded-lg hover:bg-gray-600 transition-colors duration-300 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 shadow-lg"
                            >
                                Cancel
                            </button>
                        </div>
                    ) : gameState === GameState.TaskComplete ? (
                         <button
                            onClick={handleNextExplorerTask}
                            className="w-full py-3 bg-green-600 text-white font-bold rounded-lg hover:bg-green-700 transition-colors duration-300 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 shadow-lg"
                        >
                            Next Task
                        </button>
                    ) : (
                         <MainActionButtons
                            isInputDisabled={isInputDisabled}
                            isListening={isListening}
                            userInput={userInput}
                            handleSubmit={handleSubmit}
                            toggleListening={toggleListening}
                            handleResetCharacter={handleResetCharacter}
                            submitText="Go!"
                            allTasksCompleted={allTasksCompleted}
                            isFeedbackState={isFeedbackState}
                        />
                    )}
                </div>
                </>
               )}
            </div>

            <div className="w-full pt-4 border-t border-gray-200 grid grid-cols-2 sm:grid-cols-3 gap-4">
                <ToggleSwitch isChecked={activeMode === 'explorer'} onChange={(c) => c && resetToExplorerMode()} label="Explorer" disabled={isTextEditorMode} />
                <ToggleSwitch isChecked={activeMode === 'guide'} onChange={toggleDirectionsGuideMode} label="Guide" disabled={isTextEditorMode} />
                <ToggleSwitch isChecked={activeMode === 'dialogue'} onChange={toggleDialogueMode} label="Dialogue" disabled={isTextEditorMode} />
                <ToggleSwitch isChecked={activeMode === 'guessing'} onChange={toggleGuessingGameMode} label="Guessing" disabled={isTextEditorMode} />
                <ToggleSwitch isChecked={activeMode === 'pronunciation'} onChange={togglePronunciationMode} label="Speak" disabled={isTextEditorMode}/>
                <ToggleSwitch isChecked={isTextEditorMode} onChange={toggleTextEditorMode} label="Editor" />
                <ToggleSwitch isChecked={isEasyMode} onChange={setIsEasyMode} label="Easy Mode" disabled={isTextEditorMode} />
                <ToggleSwitch isChecked={isAudioMode} onChange={setIsAudioMode} label="Audio Mode" disabled={isTextEditorMode} />
                <ToggleSwitch isChecked={isSlowMode} onChange={setIsSlowMode} label="Slow Mode" disabled={isTextEditorMode} />
                <ToggleSwitch isChecked={showIntersectionLabels} onChange={setShowIntersectionLabels} label="Show Intersection Labels" disabled={isTextEditorMode} />
            </div>
        </div>
    );
};

export default GameUI;