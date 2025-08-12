

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Map from './components/Map';
import GameUI from './components/GameUI';
import { getNextMove, getPronunciationAnalysis } from './services/geminiService';
import { calculateClientMove, findPathAndDirectionsToLandmark, generateLandmarkDescription } from './services/clientMoveCalculator';
import { LANDMARKS, GUESSING_GAME_DATA, AUDIO_URLS, DIRECTIONS_GUIDE_DATA, PRONUNCIATION_DATA } from './constants';
import { Point, Landmark, MoveResponse, GameState, Orientation, Highlight, Task, DialogueState, GuessingTask, GuessingGameState, PronunciationAnalysis, PronunciationTask, DirectionStep } from './types';
import { getDistance } from './services/clientMoveCalculator';

const MOVEMENT_SPEED = 20; // Map units per second
const COMPLETION_TOLERANCE = 20; // How close character needs to be to landmark to complete a task

const TASKS_DATA: Task[] = [
    { name: 'Museum', confirmation: "it's next to the mall", highlights: [{type: 'landmark_area', data: ['Museum', 'Mall']}] },
    { name: 'School', confirmation: "it's on the corner of middle street and second avenue", highlights: [{type: 'landmark_area', data: ['School']}, {type: 'intersection', data: ['Middle Street', 'Second Avenue']}] },
    { name: 'Restaurant', confirmation: "it's next to the swimming pool", highlights: [{type: 'landmark_area', data: ['Restaurant', 'Swimming Pool']}] },
    { name: 'Zoo', confirmation: "it's next to the book store", highlights: [{type: 'landmark_area', data: ['Zoo', 'Book Store']}] },
];
const TASKS = TASKS_DATA.map(t => t.name);

type ActiveMode = 'explorer' | 'dialogue' | 'guessing' | 'guide' | 'pronunciation' | 'textEditor';

const getPlainTextFromHtml = (html: string): string => {
    try {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = html;
        return tempDiv.textContent || tempDiv.innerText || '';
    } catch (e) {
        console.error("Could not parse HTML from input", e);
        // Fallback for invalid HTML which might be passed during user input
        return html; 
    }
};

const extractCoreDescription = (fullDescription: string, landmarkName: string): string => {
    const itsIndex = fullDescription.indexOf("It's");
    if (itsIndex !== -1) {
        return fullDescription.substring(itsIndex);
    }
    const prefix = `This is the ${landmarkName}. `;
     if (fullDescription.startsWith(prefix)) {
        return fullDescription.substring(prefix.length);
    }
    return fullDescription; // Fallback
};


const App: React.FC = () => {
    const [gameState, setGameState] = useState<GameState>(GameState.Playing);
    const [activeMode, setActiveMode] = useState<ActiveMode>('explorer');
    const [characterPosition, setCharacterPosition] = useState<Point>(LANDMARKS[0].position);
    const [characterOrientation, setCharacterOrientation] = useState<Orientation>('E');
    const [userInput, setUserInput] = useState<string>('');
    const [feedback, setFeedback] = useState<MoveResponse | null>(null);
    const [pathHistory, setPathHistory] = useState<Point[]>([LANDMARKS[0].position]);
    const [highlightedArea, setHighlightedArea] = useState<Highlight[] | null>(null);
    const [pathPreview, setPathPreview] = useState<Point[] | null>(null);
    const [characterTransitionDuration, setCharacterTransitionDuration] = useState<number>(0);
    const [showIntersectionLabels, setShowIntersectionLabels] = useState<boolean>(true);
    const [isEasyMode, setIsEasyMode] = useState<boolean>(true);
    const [isAudioMode, setIsAudioMode] = useState<boolean>(false);
    const [isSlowMode, setIsSlowMode] = useState<boolean>(false);
    const [isListening, setIsListening] = useState(false);
    const [currentTaskIndex, setCurrentTaskIndex] = useState(0);

    // Dialogue Mode state
    const [dialogueState, setDialogueState] = useState<DialogueState>(DialogueState.NotStarted);
    const [dialogueTarget, setDialogueTarget] = useState<Landmark | null>(null);
    const [dialogueChoices, setDialogueChoices] = useState<string[]>([]);

    // Guessing Game state
    const [guessingGameState, setGuessingGameState] = useState<GuessingGameState>(GuessingGameState.Asking);
    const [guessingGameTask, setGuessingGameTask] = useState<GuessingTask | null>(null);
    const [guessingChoices, setGuessingChoices] = useState<string[]>([]);
    
    // Directions Guide state
    const [guideTaskIndex, setGuideTaskIndex] = useState(0);
    const [guideStepIndex, setGuideStepIndex] = useState(0);

    // Pronunciation Practice state
    const [pronunciationTarget, setPronunciationTarget] = useState<{taskIndex: number, sentenceIndex: number} | null>(null);
    const [pronunciationAnalysis, setPronunciationAnalysis] = useState<PronunciationAnalysis | null>(null);
    const [pendingAnalysisItem, setPendingAnalysisItem] = useState<{ taskIndex: number, sentenceIndex: number, userTranscript: string, audioUrl: string } | null>(null);
    const [tooltipLanguage, setTooltipLanguage] = useState<'en' | 'vi'>('en');
    const [lastRecordingUrl, setLastRecordingUrl] = useState<string | null>(null);


    const recognitionRef = useRef<any>(null);
    const silenceTimerRef = useRef<number | null>(null);
    const audioRef = useRef<HTMLAudioElement>(null);
    const lastTranscriptRef = useRef('');

    const playAudioUrl = useCallback((url: string) => {
        if (!isAudioMode || !audioRef.current) return;
        const audio = audioRef.current;

        // Always cancel any browser speech synthesis that might be running
        window.speechSynthesis.cancel();

        // If the requested url is the same as the one playing, do nothing.
        // If it's the same but paused, just play it without reloading.
        if (audio.currentSrc === url) {
            if (audio.paused) {
                audio.play().catch(e => console.error("Error resuming audio:", e));
            }
            return;
        }

        // A new URL is requested.
        audio.pause();
        audio.src = url;
        const playPromise = audio.play();

        if (playPromise !== undefined) {
            playPromise.catch(error => {
                // AbortError is expected if user clicks another audio button quickly.
                // We can safely ignore it as the new sound will play.
                if (error.name !== 'AbortError') {
                    console.error("Error playing audio URL:", error);
                }
            });
        }
    }, [isAudioMode]);

    const speak = useCallback((text: string) => {
        if (!isAudioMode) return;
        
        // Always cancel any existing speech synthesis.
        window.speechSynthesis.cancel();

        const audioUrl = AUDIO_URLS[text];

        if (audioUrl) {
            // This function is now robust enough to handle interruptions.
            playAudioUrl(audioUrl);
        } else if (window.speechSynthesis) {
            // If we are about to use the browser's TTS, we should pause any
            // ongoing playback from the <audio> element to prevent overlap.
            if (audioRef.current && !audioRef.current.paused) {
                audioRef.current.pause();
            }
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.lang = 'en-US';
            utterance.rate = 0.9;
            window.speechSynthesis.speak(utterance);
        }
    }, [isAudioMode, playAudioUrl]);
    
    const normalize = useCallback((text: string) => {
        // First, trim and convert to lower case.
        let normalizedText = text.trim().toLowerCase();

        // Replace street abbreviations like st, st., str, str. with "street".
        // The \b ensures we match whole words only, avoiding replacement in words like "first".
        // The \.? handles an optional period after the abbreviation.
        normalizedText = normalizedText.replace(/\b(st|str)\b\.?/g, 'street');
        
        // Replace abbreviations for "Second Avenue"
        normalizedText = normalizedText.replace(/\b2nd\s+ave\.?\b/g, 'second avenue');

        if (isEasyMode) {
            // In easy mode, also remove common punctuation, including apostrophes.
            normalizedText = normalizedText.replace(/[.,?'!']/g, '');
        }
        
        // Standardize multiple whitespace characters into single spaces
        normalizedText = normalizedText.replace(/\s+/g, ' ');

        return normalizedText.trim();
    }, [isEasyMode]);
    
    const startNewDialogueQuestion = useCallback(() => {
        const potentialTargets = LANDMARKS.filter(l => {
            if (l.name === 'Start') return false;
            const desc = generateLandmarkDescription(l.name);
            return desc && desc.description.includes("It's");
        });
        
        if (potentialTargets.length < 3) {
            console.error("Not enough landmarks with valid descriptions to start dialogue game.");
            return;
        };

        const randomTarget = potentialTargets[Math.floor(Math.random() * potentialTargets.length)];
        const correctAnswerObj = generateLandmarkDescription(randomTarget.name);
        
        if (!correctAnswerObj) return;
        
        const correctAnswer = extractCoreDescription(correctAnswerObj.description, randomTarget.name);

        const distractors: string[] = [];
        const otherLandmarks = potentialTargets.filter(l => l.name !== randomTarget.name);
        otherLandmarks.sort(() => 0.5 - Math.random());

        for (let i = 0; i < otherLandmarks.length && distractors.length < 2; i++) {
            const distractorLandmark = otherLandmarks[i];
            const distractorAnswerObj = generateLandmarkDescription(distractorLandmark.name);
            if (distractorAnswerObj) {
                const distractorAnswer = extractCoreDescription(distractorAnswerObj.description, distractorLandmark.name);
                if (!distractors.includes(distractorAnswer) && distractorAnswer !== correctAnswer) {
                    distractors.push(distractorAnswer);
                }
            }
        }

        const choices = [correctAnswer, ...distractors].sort(() => 0.5 - Math.random());
        
        setDialogueChoices(choices);
        setDialogueTarget(randomTarget);
        setFeedback({
            moveSuccessful: false,
            feedback: `Where's the ${randomTarget.name}?`,
            newPosition: characterPosition, newOrientation: 'E',
        });
        setDialogueState(DialogueState.AwaitingDescription);
        setUserInput('');
        setHighlightedArea(null);
    }, [characterPosition]);

    const handleDialogueChoice = useCallback((choice: string) => {
        if (!dialogueTarget) return;

        const correctAnswerObj = generateLandmarkDescription(dialogueTarget.name);
        const correctAnswer = correctAnswerObj ? extractCoreDescription(correctAnswerObj.description, dialogueTarget.name) : '';
        
        const isCorrect = choice === correctAnswer;

        if (isCorrect) {
            setFeedback({
                moveSuccessful: true,
                feedback: "Correct! Nicely done!",
                newPosition: characterPosition,
                newOrientation: 'E',
            });
            setHighlightedArea([{ type: 'landmark_area', data: [dialogueTarget.name] }]);
        } else {
             setFeedback({
                moveSuccessful: false,
                feedback: `Not quite. The correct answer was: "${correctAnswer}"`,
                newPosition: characterPosition,
                newOrientation: 'E',
            });
            setHighlightedArea(null);
        }

        setDialogueState(DialogueState.AnswerFeedback);
        setDialogueChoices([]);

    }, [characterPosition, dialogueTarget]);

    const handleDialogueSubmit = useCallback(() => {
        const plainTextUserInput = getPlainTextFromHtml(userInput);
        const normalizedInput = normalize(plainTextUserInput);

        if (dialogueState === DialogueState.AwaitingHelpOffer) {
            if (normalizedInput === normalize('Yes, of course. How can I help?')) {
                startNewDialogueQuestion();
            } else {
                setFeedback({
                    moveSuccessful: false,
                    feedback: "That's not quite right. Try replying with 'Yes, of course. How can I help?'",
                    newPosition: characterPosition, newOrientation: 'E',
                });
            }
        } else if (dialogueState === DialogueState.AwaitingDescription && dialogueTarget) {
             const correctAnswerObj = generateLandmarkDescription(dialogueTarget.name);
             const correctAnswer = correctAnswerObj ? normalize(extractCoreDescription(correctAnswerObj.description, dialogueTarget.name)) : '';
             const isCorrect = normalizedInput === correctAnswer;

             if (isCorrect) {
                setFeedback({
                    moveSuccessful: true,
                    feedback: "Correct! Nicely done!",
                    newPosition: characterPosition,
                    newOrientation: 'E',
                });
                setHighlightedArea([{ type: 'landmark_area', data: [dialogueTarget.name] }]);
            } else {
                 setFeedback({
                    moveSuccessful: false,
                    feedback: `Not quite. The correct answer was: "${extractCoreDescription(correctAnswerObj!.description, dialogueTarget.name)}"`,
                    newPosition: characterPosition,
                    newOrientation: 'E',
                });
                setHighlightedArea(null);
            }
            setDialogueState(DialogueState.AnswerFeedback);
            setDialogueChoices([]);
        }

        setUserInput('');

    }, [characterPosition, dialogueState, normalize, startNewDialogueQuestion, userInput, dialogueTarget]);


    const startNewGuessingGameQuestion = useCallback(() => {
        const randomTask = GUESSING_GAME_DATA[Math.floor(Math.random() * GUESSING_GAME_DATA.length)];
        setGuessingGameTask(randomTask);
        setFeedback({
            moveSuccessful: false,
            feedback: randomTask.prompt,
            newPosition: characterPosition,
            newOrientation: 'E',
        });
        
        // Generate choices for hints
        const correctAnswer = randomTask.landmarkName;
        const distractors: string[] = [];
        const otherLandmarks = LANDMARKS.filter(l => l.name !== correctAnswer && l.name !== 'Start');
        otherLandmarks.sort(() => 0.5 - Math.random());

        for (let i = 0; i < otherLandmarks.length && distractors.length < 2; i++) {
            distractors.push(otherLandmarks[i].name);
        }

        const choices = [correctAnswer, ...distractors].sort(() => 0.5 - Math.random());
        setGuessingChoices(choices);

        setGuessingGameState(GuessingGameState.Asking);
        setUserInput('');
        setHighlightedArea(null);
    }, [characterPosition]);

    const handleGuessingGameSubmit = useCallback(() => {
        const plainTextUserInput = getPlainTextFromHtml(userInput);
        if (!guessingGameTask || !plainTextUserInput.trim()) return;

        const normalizedInput = normalize(plainTextUserInput);
        // FIX: Use the 'answer' field from the task data, which contains the correct pronoun.
        const correctAnswer = normalize(guessingGameTask.answer);
        const correct = normalizedInput === correctAnswer;

        if (correct) {
            setFeedback({
                moveSuccessful: true,
                feedback: "Correct! Nicely done!",
                newPosition: characterPosition,
                newOrientation: 'E',
            });
            setHighlightedArea([{ type: 'landmark_area', data: [guessingGameTask.landmarkName] }]);
        } else {
            setFeedback({
                moveSuccessful: false,
                feedback: `Not quite. The answer was: "${guessingGameTask.answer}"`,
                newPosition: characterPosition,
                newOrientation: 'E',
            });
            setHighlightedArea(null);
        }
        setGuessingGameState(GuessingGameState.AnswerFeedback);
        setUserInput('');
    }, [characterPosition, guessingGameTask, normalize, userInput]);
    
    const handleTaskCompletion = useCallback(() => {
        const isLastTask = currentTaskIndex === TASKS.length - 1;
        const currentTask = TASKS_DATA[currentTaskIndex];
    
        if (currentTask.highlights) {
            setHighlightedArea(currentTask.highlights);
        }
    
        if (isLastTask) {
            setGameState(GameState.AllTasksDone);
            setFeedback({
                moveSuccessful: true,
                feedback: "Congratulations! You've completed all the tasks!",
                newPosition: characterPosition,
                newOrientation: characterOrientation,
            });
        } else {
            setGameState(GameState.TaskComplete);
            setFeedback({
                moveSuccessful: true,
                feedback: `Great job! You found the ${currentTask.name}!`,
                newPosition: characterPosition,
                newOrientation: characterOrientation,
            });
        }
    }, [characterOrientation, characterPosition, currentTaskIndex]);

    const handleNextExplorerTask = () => {
        const startPosition = LANDMARKS.find(l => l.name === 'Start')!.position;
        const newIndex = currentTaskIndex + 1;
        setCurrentTaskIndex(newIndex);
        setGameState(GameState.Playing);
        setHighlightedArea(null);
        setCharacterPosition(startPosition);
        setCharacterOrientation('E');
        setPathHistory([startPosition]);
        setFeedback({
             moveSuccessful: false,
             feedback: `How can I get to the ${TASKS[newIndex]}?`,
             newPosition: startPosition,
             newOrientation: 'E',
        });
    };
    
    const handlePreviousExplorerTask = () => {
        if (currentTaskIndex === 0) return;
        const startPosition = LANDMARKS.find(l => l.name === 'Start')!.position;
        const newIndex = currentTaskIndex - 1;
        setCurrentTaskIndex(newIndex);
        setGameState(GameState.Playing);
        setHighlightedArea(null);
        setCharacterPosition(startPosition);
        setCharacterOrientation('E');
        setPathHistory([startPosition]);
        setFeedback({
             moveSuccessful: false,
             feedback: `How can I get to the ${TASKS[newIndex]}?`,
             newPosition: startPosition,
             newOrientation: 'E',
        });
    };
    
    const handleSkipExplorerTask = () => {
        const startPosition = LANDMARKS.find(l => l.name === 'Start')!.position;
        // Use modulo to loop through tasks
        const newIndex = (currentTaskIndex + 1) % TASKS.length;

        setCurrentTaskIndex(newIndex);
        setGameState(GameState.Playing);
        setHighlightedArea(null);
        setCharacterPosition(startPosition);
        setCharacterOrientation('E');
        setPathHistory([startPosition]);
        setUserInput('');
        setPathPreview(null);
        setFeedback({
            moveSuccessful: false,
            feedback: `How can I get to the ${TASKS[newIndex]}?`,
            newPosition: startPosition,
            newOrientation: 'E',
        });
    };

    const handleSubmit = useCallback(async () => {
        const plainTextUserInput = getPlainTextFromHtml(userInput);
        if (!plainTextUserInput.trim()) return;
        lastTranscriptRef.current = ''; // Clear ref on any submission

        if (activeMode === 'dialogue') {
            handleDialogueSubmit();
            return;
        }
        if (activeMode === 'guessing') {
            handleGuessingGameSubmit();
            return;
        }
        if (activeMode === 'pronunciation' || activeMode === 'textEditor' || activeMode === 'guide') {
            return;
        }
        if (gameState !== GameState.Playing) return;

        let isPreviewing = false;
        let hasHighlight = false;

        const normalizedInput = normalize(plainTextUserInput);
        const currentTask = TASKS_DATA[currentTaskIndex];

        if (currentTask && normalizedInput === normalize(currentTask.confirmation)) {
            const targetLandmark = LANDMARKS.find(l => l.name === currentTask.name);
            if (targetLandmark) {
                const distanceToLandmark = getDistance(characterPosition, targetLandmark.position);

                if (distanceToLandmark <= COMPLETION_TOLERANCE) {
                    handleTaskCompletion();
                } else {
                    setFeedback({
                        moveSuccessful: false,
                        feedback: `That's the right idea, but you are not at the ${currentTask.name} yet. Keep going!`,
                        newPosition: characterPosition,
                        newOrientation: characterOrientation,
                    });
                    setGameState(GameState.Feedback);
                }
            }
        } else {
            setGameState(GameState.Loading);
            setFeedback(null);
            setHighlightedArea(null);
            setPathPreview(null);
            
            const clientResponse = calculateClientMove(characterPosition, characterOrientation, normalizedInput);
            let response: MoveResponse;
            if (clientResponse) {
                response = clientResponse;
            } else {
                response = await getNextMove(characterPosition, characterOrientation, plainTextUserInput);
            }
            
            setFeedback(response);
    
            if (response.highlight) {
                hasHighlight = true;
                setHighlightedArea([response.highlight]);
                if (!response.moveSuccessful) {
                     setTimeout(() => setHighlightedArea(null), 4000); 
                }
            }
            
            if (response.moveSuccessful && response.pathPreview && response.pathPreview.length > 0) {
                isPreviewing = true;
                setPathPreview(response.pathPreview);
                setGameState(GameState.PreviewingMove);
            } else {
                setGameState(GameState.Feedback);
            }
        }
        
        // Consolidated logic for clearing input.
        // Keep input for previews and successful queries with highlights. Clear for everything else.
        if (!isPreviewing && !hasHighlight) {
            setUserInput('');
        }

    }, [activeMode, characterOrientation, characterPosition, currentTaskIndex, gameState, handleDialogueSubmit, handleGuessingGameSubmit, handleTaskCompletion, normalize, userInput]);

    const triggerPronunciationAnalysis = useCallback(async () => {
        if (!pendingAnalysisItem) return;

        const { taskIndex, sentenceIndex, userTranscript } = pendingAnalysisItem;
        const currentTask = PRONUNCIATION_DATA[taskIndex];
        const currentSentence = currentTask.answerSentences?.[sentenceIndex];

        if (!currentSentence) return;
        
        setGameState(GameState.Loading);
        setPronunciationAnalysis(null);
        
        const analysis = await getPronunciationAnalysis(currentSentence.text, userTranscript);

        setPronunciationAnalysis(analysis);
        setPronunciationTarget({ taskIndex, sentenceIndex }); // Ensure the target is set to the analyzed item
        setPendingAnalysisItem(null); // Clear the pending item
        setGameState(GameState.Playing);
    }, [pendingAnalysisItem]);


    useEffect(() => {
        if (activeMode !== 'pronunciation' && activeMode !== 'textEditor' && activeMode !== 'guide' && feedback?.feedback) {
            speak(feedback.feedback);
        }
    }, [feedback, activeMode, speak]);

    const resetToExplorerMode = useCallback(() => {
        setActiveMode('explorer');
        const startPosition = LANDMARKS.find(l => l.name === 'Start')!.position;
        setGameState(GameState.Playing);
        setCharacterPosition(startPosition);
        setCharacterOrientation('E');
        setUserInput('');
        setPathHistory([startPosition]);
        setHighlightedArea(null);
        setPathPreview(null);
        setCurrentTaskIndex(0);
        setGuideTaskIndex(0);
        setGuideStepIndex(0);
        setDialogueState(DialogueState.NotStarted);
        setDialogueTarget(null);
        setDialogueChoices([]);
        setGuessingGameState(GuessingGameState.Asking);
        setGuessingGameTask(null);
        setPronunciationAnalysis(null);
        setPronunciationTarget(null);
        setPendingAnalysisItem(null);
        setFeedback({
            moveSuccessful: false,
            feedback: `How can I get to the ${TASKS[0]}?`,
            newPosition: startPosition,
            newOrientation: 'E',
        });
    }, []);
    
    useEffect(() => {
        // Set initial prompt for Explorer Challenge
        resetToExplorerMode();
    }, [resetToExplorerMode]);

    useEffect(() => {
        // In slow mode, the user must click "Go!" manually.
        if (isSlowMode) {
            return;
        }

        if (!isListening && lastTranscriptRef.current && activeMode !== 'pronunciation' && activeMode !== 'textEditor') {
             if (isAudioMode) {
                 handleSubmit();
            }
        }
    }, [isListening, activeMode, isAudioMode, handleSubmit, isSlowMode]);

    useEffect(() => {
        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        if (SpeechRecognition) {
            const recognition = new SpeechRecognition();
            recognition.continuous = true;
            recognition.interimResults = true;
            recognition.lang = 'en-US';
            recognitionRef.current = recognition;
        } else {
            console.warn("Speech Recognition API not supported in this browser.");
        }
    }, []);

    const toggleListening = useCallback(() => {
        const recognition = recognitionRef.current;
        if (!recognition || isListening) return;

        // Reset state for new recording
        lastTranscriptRef.current = '';
        if(activeMode !== 'pronunciation') {
             setUserInput('');
        } else {
            // New recording starts, clear old pending and analyzed states
            setPronunciationAnalysis(null);
            setPendingAnalysisItem(null);
            setLastRecordingUrl(null);
        }
        
        if (silenceTimerRef.current) {
            clearTimeout(silenceTimerRef.current);
        }

        navigator.mediaDevices.getUserMedia({ audio: true })
            .then(stream => {
                // Stop any TTS or audio file playback
                if (isAudioMode) {
                    if (window.speechSynthesis) window.speechSynthesis.cancel();
                    if (audioRef.current) audioRef.current.pause();
                }

                // Setup MediaRecorder
                const audioChunks: Blob[] = [];
                const mediaRecorder = new MediaRecorder(stream);
                
                mediaRecorder.ondataavailable = event => {
                    audioChunks.push(event.data);
                };

                mediaRecorder.onstop = () => {
                    if (audioChunks.length > 0) {
                        const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
                        const url = URL.createObjectURL(audioBlob);
                        setLastRecordingUrl(url);

                        if (activeMode === 'pronunciation' && pronunciationTarget) {
                            setPendingAnalysisItem({
                                ...pronunciationTarget,
                                userTranscript: lastTranscriptRef.current,
                                audioUrl: url
                            });
                        }
                    }
                    stream.getTracks().forEach(track => track.stop()); // Release mic
                };
                
                // Add event listeners to recognition instance
                recognition.onresult = (event: any) => {
                    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
                    silenceTimerRef.current = window.setTimeout(() => {
                        if (recognitionRef.current) {
                           recognitionRef.current.stop();
                        }
                    }, 2500); // 2.5 seconds of silence will stop the recording.

                    let transcript = '';
                    for (let i = event.resultIndex; i < event.results.length; ++i) {
                        transcript += event.results[i][0].transcript;
                    }
                    lastTranscriptRef.current = transcript;
                    if (activeMode !== 'pronunciation' && activeMode !== 'textEditor') {
                        setUserInput(transcript);
                    }
                };
            
                recognition.onend = () => {
                    if (silenceTimerRef.current) {
                        clearTimeout(silenceTimerRef.current);
                        silenceTimerRef.current = null;
                    }
                    setIsListening(false);
                    if (mediaRecorder.state === 'recording') {
                        mediaRecorder.stop();
                    }
                };
            
                recognition.onerror = (event: any) => {
                    if (silenceTimerRef.current) {
                        clearTimeout(silenceTimerRef.current);
                        silenceTimerRef.current = null;
                    }
                    console.error('Speech recognition error', event.error);
                    if (event.error === 'no-speech' && activeMode === 'explorer') {
                         setFeedback({
                            moveSuccessful: false,
                            feedback: "I didn't hear anything. Please try again.",
                            newPosition: characterPosition,
                            newOrientation: characterOrientation,
                        });
                        setGameState(GameState.Feedback);
                    }
                    setIsListening(false);
                    if (mediaRecorder.state === 'recording') {
                        mediaRecorder.stop();
                    }
                };
                
                // Start processes
                setIsListening(true);
                mediaRecorder.start();
                recognition.start();

            }).catch(err => {
                console.error("Microphone access error:", err);
                setIsListening(false);
            });
    }, [isListening, activeMode, isAudioMode, characterPosition, characterOrientation, pronunciationTarget]);
    
    const handleStartPronunciationPractice = (taskIndex: number, sentenceIndex: number) => {
        setPronunciationTarget({ taskIndex, sentenceIndex });
        toggleListening();
    };

    const handleConfirmMove = async () => {
        if (!feedback || !feedback.pathPreview || feedback.pathPreview.length < 2) return;

        setGameState(GameState.Moving);
        setPathPreview(null);
        setHighlightedArea(null);
        setUserInput(''); // Clear input after confirmation

        const path = feedback.pathPreview;
        const newPathHistory = [...pathHistory];

        for (let i = 0; i < path.length - 1; i++) {
            const startPoint = path[i];
            const endPoint = path[i + 1];

            if (i >= 0) {
                const currentPoint = path[i];
                const nextPoint = path[i + 1];
                const deltaX = nextPoint.x - currentPoint.x;
                const deltaY = nextPoint.y - currentPoint.y;

                let segmentOrientation: Orientation = characterOrientation;
                if (Math.abs(deltaX) > Math.abs(deltaY)) {
                    segmentOrientation = deltaX > 0 ? 'E' : 'W';
                } else if (Math.abs(deltaY) > 0) {
                    segmentOrientation = deltaY > 0 ? 'S' : 'N';
                }
                 if(segmentOrientation !== characterOrientation) {
                    setCharacterOrientation(segmentOrientation);
                }
            }

            const distance = Math.sqrt(Math.pow(endPoint.x - startPoint.x, 2) + Math.pow(endPoint.y - startPoint.y, 2));
            const duration = (distance / MOVEMENT_SPEED) * 1000;

            setCharacterTransitionDuration(duration);
            setCharacterPosition(endPoint);
            newPathHistory.push(endPoint);

            await new Promise(resolve => setTimeout(resolve, duration));
        }
        
        const finalPosition = feedback.newPosition;
        setCharacterPosition(finalPosition);
        setCharacterOrientation(feedback.newOrientation);
        setPathHistory([...new Set(newPathHistory.map(p => JSON.stringify(p)))].map(s => JSON.parse(s)));
        
        setGameState(GameState.Playing);
        setFeedback({
            moveSuccessful: false,
            feedback: `How can I get to the ${TASKS[currentTaskIndex]}?`,
            newPosition: finalPosition,
            newOrientation: feedback.newOrientation,
        });
    };

    const handleCancelMove = () => {
        setGameState(GameState.Playing);
        setPathPreview(null);
        setHighlightedArea(null);
        setUserInput(''); // Clear the input on cancel
        setFeedback({
            moveSuccessful: false,
            feedback: `How can I get to the ${TASKS[currentTaskIndex]}?`,
            newPosition: characterPosition,
            newOrientation: characterOrientation,
        });
    };

    const handleResetCharacter = () => {
        resetToExplorerMode();
    };

    const toggleDialogueMode = (enabled: boolean) => {
        if (enabled) {
            setActiveMode('dialogue');
            setGameState(GameState.Dialogue);
            setDialogueState(DialogueState.Greeting);
            setFeedback({
                moveSuccessful: false,
                feedback: 'Can you help me?',
                newPosition: characterPosition, newOrientation: 'E',
            });
            setUserInput('');
            setHighlightedArea(null);
            setDialogueChoices([]);
            setTimeout(() => setDialogueState(DialogueState.AwaitingHelpOffer), 10);
        } else {
             if (activeMode === 'dialogue') resetToExplorerMode();
        }
    }

    const toggleGuessingGameMode = (enabled: boolean) => {
        if (enabled) {
            setActiveMode('guessing');
            setGameState(GameState.GuessingGame);
            startNewGuessingGameQuestion();
        } else {
            if (activeMode === 'guessing') resetToExplorerMode();
        }
    }
    
    const setGuideMapState = useCallback((step: DirectionStep | undefined) => {
        if (!step) {
            setPathPreview(null);
            setHighlightedArea(null);
            return;
        }
        setPathPreview(step.pathPreview || null);
        if (step.highlight) {
            setHighlightedArea(Array.isArray(step.highlight) ? step.highlight : [step.highlight]);
        } else {
            setHighlightedArea(null);
        }
    }, []);

    const toggleDirectionsGuideMode = (enabled: boolean) => {
        if (enabled) {
            setActiveMode('guide');
            setGameState(GameState.DirectionsGuide);
            setGuideTaskIndex(0);
            setGuideStepIndex(0);
            setCharacterPosition(LANDMARKS.find(l => l.name === 'Start')!.position);
            setCharacterOrientation('E');
            setPathHistory([LANDMARKS.find(l => l.name === 'Start')!.position]);
            
            const firstTaskName = TASKS[0];
            const firstGuideData = DIRECTIONS_GUIDE_DATA[firstTaskName];
            setGuideMapState(firstGuideData?.[0]);

        } else {
            if (activeMode === 'guide') resetToExplorerMode();
        }
    }
    
    const togglePronunciationMode = (enabled: boolean) => {
        if (enabled) {
            setActiveMode('pronunciation');
            setGameState(GameState.Playing);
            setPronunciationTarget(null);
            setPronunciationAnalysis(null);
        } else {
             if (activeMode === 'pronunciation') resetToExplorerMode();
        }
    }
    
    const toggleTextEditorMode = (enabled: boolean) => {
        if (enabled) {
            setActiveMode('textEditor');
            setGameState(GameState.Playing); // Neutral state
            setFeedback(null);
            setHighlightedArea(null);
            setPathPreview(null);
            if (isListening) {
                if (recognitionRef.current) recognitionRef.current.stop();
            }
        } else {
            if (activeMode === 'textEditor') resetToExplorerMode();
        }
    };

    const handleNextGuideTask = () => {
        const newIndex = (guideTaskIndex + 1) % TASKS_DATA.length;
        setGuideTaskIndex(newIndex);
        setGuideStepIndex(0);
        setCharacterPosition(LANDMARKS.find(l => l.name === 'Start')!.position);
        setCharacterOrientation('E');
        const guideData = DIRECTIONS_GUIDE_DATA[TASKS_DATA[newIndex].name];
        setGuideMapState(guideData?.[0]);
    };
    
    const handleGuideStepChange = (newStepIndex: number) => {
        const guideData = DIRECTIONS_GUIDE_DATA[TASKS_DATA[guideTaskIndex].name];
        if (!guideData || newStepIndex < 0 || newStepIndex >= guideData.length) {
            return;
        }

        const previousStep = guideData[guideStepIndex];
        setCharacterPosition(previousStep.endPosition || characterPosition);
        setCharacterOrientation(previousStep.endOrientation || characterOrientation);

        setGuideStepIndex(newStepIndex);
        setGuideMapState(guideData[newStepIndex]);
    };

    // Hide character during certain practice modes
    const mapCharacterPosition = ['dialogue', 'guessing', 'pronunciation', 'textEditor'].includes(activeMode)
        ? {x: -100, y: -100}
        : characterPosition;

    return (
        <div className="bg-gray-200 min-h-screen w-full flex flex-col items-center p-4 lg:p-6">
            <header className="text-center mb-6 w-full">
                <h1 className="text-4xl lg:text-5xl font-bold text-gray-800">Interactive Map Explorer</h1>
                <p className="text-lg text-gray-600 mt-2">Practice giving directions and explore the town!</p>
            </header>
            <div className="w-full max-w-screen-2xl mx-auto flex flex-col lg:flex-row items-start justify-center gap-8">
                <Map 
                  characterPosition={mapCharacterPosition} 
                  characterOrientation={characterOrientation}
                  pathHistory={pathHistory}
                  pathPreview={pathPreview}
                  isMoving={gameState === GameState.Moving}
                  highlightedArea={highlightedArea}
                  characterTransitionDuration={characterTransitionDuration}
                  showIntersectionLabels={showIntersectionLabels}
                  gameState={gameState}
                  currentTaskName={TASKS[currentTaskIndex]}
                  speak={speak}
                  isAudioMode={isAudioMode}
                  playAudioUrl={playAudioUrl}
                />
                <div className="flex-grow w-full">
                    <GameUI
                        gameState={gameState}
                        activeMode={activeMode}
                        userInput={userInput}
                        setUserInput={setUserInput}
                        handleSubmit={handleSubmit}
                        handleConfirmMove={handleConfirmMove}
                        handleCancelMove={handleCancelMove}
                        handleResetCharacter={handleResetCharacter}
                        feedback={feedback}
                        showIntersectionLabels={showIntersectionLabels}
                        setShowIntersectionLabels={setShowIntersectionLabels}
                        isEasyMode={isEasyMode}
                        setIsEasyMode={setIsEasyMode}
                        isAudioMode={isAudioMode}
                        setIsAudioMode={setIsAudioMode}
                        isSlowMode={isSlowMode}
                        setIsSlowMode={setIsSlowMode}
                        isListening={isListening}
                        toggleListening={toggleListening}
                        tasks={TASKS}
                        currentTaskIndex={currentTaskIndex}
                        dialogueState={dialogueState}
                        toggleDialogueMode={toggleDialogueMode}
                        startNewDialogueQuestion={startNewDialogueQuestion}
                        dialogueChoices={dialogueChoices}
                        handleDialogueChoice={handleDialogueChoice}
                        guessingGameState={guessingGameState}
                        guessingChoices={guessingChoices}
                        toggleGuessingGameMode={toggleGuessingGameMode}
                        startNewGuessingGameQuestion={startNewGuessingGameQuestion}
                        speak={speak}
                        AUDIO_URLS={AUDIO_URLS}
                        DIRECTIONS_GUIDE_DATA={DIRECTIONS_GUIDE_DATA}
                        guideTaskIndex={guideTaskIndex}
                        guideStepIndex={guideStepIndex}
                        toggleDirectionsGuideMode={toggleDirectionsGuideMode}
                        handleNextGuideTask={handleNextGuideTask}
                        handleGuideStepChange={handleGuideStepChange}
                        handleNextExplorerTask={handleNextExplorerTask}
                        handlePreviousExplorerTask={handlePreviousExplorerTask}
                        handleSkipExplorerTask={handleSkipExplorerTask}
                        playAudioUrl={playAudioUrl}
                        // Pronunciation Props
                        pronunciationTasks={PRONUNCIATION_DATA}
                        pronunciationAnalysis={pronunciationAnalysis}
                        handleStartPronunciationPractice={handleStartPronunciationPractice}
                        pronunciationTarget={pronunciationTarget}
                        togglePronunciationMode={togglePronunciationMode}
                        toggleTextEditorMode={toggleTextEditorMode}
                        tooltipLanguage={tooltipLanguage}
                        setTooltipLanguage={setTooltipLanguage}
                        lastRecordingUrl={lastRecordingUrl}
                        pendingAnalysisItem={pendingAnalysisItem}
                        triggerPronunciationAnalysis={triggerPronunciationAnalysis}
                        resetToExplorerMode={resetToExplorerMode}
                    />
                </div>
            </div>
            <audio ref={audioRef} style={{ display: 'none' }} />
            <footer className="text-center text-gray-500 text-sm mt-8">
                Powered by React, Tailwind CSS, and Google Gemini.
            </footer>
        </div>
    );
};

export default App;