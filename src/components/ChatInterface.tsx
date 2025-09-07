import React, { useState, useRef, useEffect } from 'react';
import './ChatInterface.css';

import PatientContextBar from './PatientContextBar';
import PatientContextControls from './PatientContextControls';

// Algorithm engine
import { engine } from '../lib/engine';
import { DEFAULT_SEVERITY } from '../lib/reviewConfig';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

interface ChatInterfaceProps {
  onMessage: (role: string, content: string) => void;
  selectedPersona: string;
  onPersonaChange: (persona: string) => void;
}

/** Display helpers */
const displayNameFor = (role: 'user'|'assistant', persona: string) => {
  if (role === 'user') return 'You';
  const map: Record<string,string> = {
    patient: 'AI Patient',
    doctor: 'Doctor',
    student: 'Student',
    researcher: 'Researcher'
  };
  return map[persona] ?? 'Assistant';
};

const avatarFor = (role: 'user'|'assistant', persona: string) => {
  if (role === 'user') return '🧑‍💻';
  const map: Record<string,string> = {
    patient: '🤒',
    doctor: '👩‍⚕️',
    student: '🎓',
    researcher: '🔬'
  };
  return map[persona] ?? '🤖';
};

// ===== Server base URL =====
// Make sure your Node server logs: "AI server on http://localhost:5175"
const API_BASE = 'http://localhost:5175';

// Server call: ask the patient (OpenAI wrapper)
async function askServerPatient(question: string, selectedPersona: string, caseContext: string) {
  try {
    const resp = await fetch(`${API_BASE}/api/patient/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
        question,
        // full persona from store if available
        persona: (() => {
          try {
            const { persona } = require('../lib/sessionStore').useSessionStore.getState();
            return persona ? persona : { name: selectedPersona, guarded: selectedPersona === 'patient' };
          } catch {
            return { name: selectedPersona, guarded: selectedPersona === 'patient' };
          }
        })(),
        caseContext
      })

    });
    if (!resp.ok) throw new Error(await resp.text());
    return await resp.json() as {
      reply: string;
      observations: { nodeId: string; value: -1 | 0 | 1; confidence: number }[];
    };
  } catch (e) {
    console.error('askServerPatient error', e);
    return { reply: 'Hmm, could you rephrase?', observations: [] };
  }
}

const ChatInterface: React.FC<ChatInterfaceProps> = ({
  onMessage,
  selectedPersona,
  onPersonaChange
}) => {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      content: "Hello! I'm your AI patient. Please ask me about my symptoms to practice your diagnostic skills.",
      timestamp: Date.now()
    }
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // init the algorithm engine (priors/severity; edges are in engine.ts for now)
  useEffect(() => {
    engine.init({
      diagnosisIds: ['dx.common_cold', 'dx.strep'],
      severity: DEFAULT_SEVERITY,
      priors: { 'dx.common_cold': 0.5, 'dx.strep': 0.5 },
    });
  }, []);

  const scrollToBottom = () => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); };
  useEffect(scrollToBottom, [messages]);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 140)}px`;
    }
  }, [input]);

  const handleSend = async () => {
    if (!input.trim() || isTyping) return;

    // 1) STUDENT MESSAGE
    const userMessage: Message = { role: 'user', content: input.trim(), timestamp: Date.now() };
    setMessages(prev => [...prev, userMessage]);
    onMessage('user', userMessage.content);

    setInput('');
    setIsTyping(true);

    // 2) PATIENT REPLY (OpenAI via server)
    const ai = await askServerPatient(userMessage.content, selectedPersona, /* caseContext */ '');

    // Apply observations to the algorithm (returned from server)
    if (Array.isArray(ai.observations) && ai.observations.length) {
      for (const ob of ai.observations) {
        const fid = ob.nodeId || engine.tryMatchFeature(userMessage.content);
        if (fid && (ob.value === 1 || ob.value === -1 || ob.value === 0)) {
          engine.observe(fid, ob.value);
        }
      }
    } else {
      // Fallback: try to infer a feature from the user's question and mark unknown
      const inferred = engine.tryMatchFeature(userMessage.content);
      if (inferred) engine.observe(inferred, 0);
    }

    // (Optional) Coach suggestion (log for now; render a chip later)
    const suggestion = engine.suggestNext();
    if (suggestion.question) {
      console.log('[coach] next question:', suggestion.question.text, ' (EIG≈', suggestion.eig?.toFixed(3), ')');
    }

    // 3) Show assistant reply in the chat
    const aiMessage: Message = { role: 'assistant', content: ai.reply ?? '...', timestamp: Date.now() };
    setMessages(prev => [...prev, aiMessage]);
    onMessage('assistant', aiMessage.content);
    setIsTyping(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="chat-interface">
      <PatientContextBar onClearClick={() => {
        setMessages([{ role: 'assistant', content: "Let's start again. What would you like to ask?", timestamp: Date.now() }]);
      }} />

      {/* Persona Selector */}
      <div className="persona-bar">
        <div className="persona-label">AI Persona:</div>
        <div className="persona-options">
          {[
            { id: 'patient', name: 'Patient', icon: '🤒', desc: 'Responds as a patient with symptoms' },
            { id: 'doctor', name: 'Doctor', icon: '👩‍⚕️', desc: 'Acts as an experienced physician' },
            { id: 'student', name: 'Student', icon: '🎓', desc: 'Learning medical concepts' },
            { id: 'researcher', name: 'Researcher', icon: '🔬', desc: 'Provides research-based insights' }
          ].map(persona => (
            <button
              key={persona.id}
              className={`persona-btn ${selectedPersona === persona.id ? 'active' : ''}`}
              onClick={() => onPersonaChange(persona.id)}
              title={persona.desc}
            >
              <span className="persona-icon">{persona.icon}</span>
              <span className="persona-name">{persona.name}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Messages */}
      <div className="messages-container">
        {messages.map((m, i) => {
          const name = displayNameFor(m.role, selectedPersona);
          const avatar = avatarFor(m.role, selectedPersona);
          return (
            <div key={i} className={`message-wrapper ${m.role}`}>
              <div className="message-content-wrapper">
                <div className="avatar-col">
                  <div className="msg-avatar" title={name}>{avatar}</div>
                </div>
                <div className="bubble-col">
                  <div className="msg-bubble">
                    <div className="msg-meta">
                      <span className="msg-name">{name}</span>
                      <span className="msg-time">{new Date(m.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <div className="message-content">{m.content}</div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        {isTyping && (
          <div className="message-wrapper assistant">
            <div className="message-content-wrapper">
              <div className="avatar-col">
                <div className="msg-avatar" title={displayNameFor('assistant', selectedPersona)}>
                  {avatarFor('assistant', selectedPersona)}
                </div>
              </div>
              <div className="bubble-col">
                <div className="msg-bubble">
                  <div className="msg-meta">
                    <span className="msg-name">{displayNameFor('assistant', selectedPersona)}</span>
                    <span className="msg-time">typing…</span>
                  </div>
                  <div className="typing-indicator"><span></span><span></span><span></span></div>
                </div>
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input + Patient controls */}
      <div className="input-container">
        <div className="input-wrapper">
          {/* Optional tiny toolbar — wire up later */}
          <button className="icon-btn" title="Attach (coming soon)" aria-label="Attach">
            <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" fill="none" strokeWidth="2">
              <path d="M21 15V8a5 5 0 0 0-10 0v9a3 3 0 1 0 6 0V9" />
            </svg>
          </button>

          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Ask the ${selectedPersona || 'assistant'}… (Shift+Enter for new line)`}
            className="message-input"
            rows={1}
          />

          <button onClick={handleSend} className="send-button" disabled={!input.trim() || isTyping} title="Send">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"/>
            </svg>
          </button>

          <PatientContextControls />
        </div>
      </div>
    </div>
  );
};

export default ChatInterface;
