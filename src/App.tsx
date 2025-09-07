import React, { useState } from 'react';
import ChatInterface from './components/ChatInterface';
import FlowChart from './components/FlowChart';
import InteractiveFlowChart from './components/InteractiveFlowChart';
import ReviewMode from './components/ReviewMode';
import Sidebar from './components/Sidebar';
import './App.css';

// ---- Structured data stored inside each node (used by the algo/engine) ----
export type NodeData = {
  /** Optional canonical concept id the engine/reasoner understands (e.g., 'symptom.fever') */
  conceptId?: string;

  /** Domain type aligning to your reasoning layer */
  nodeType?: 'Symptom' | 'Diagnosis' | 'RiskFactor' | 'Test' | 'Mechanism' | 'Concept';

  /** Current "finding" state for this node (if applicable) */
  findingState?: 'present' | 'absent' | 'unknown';

  /** Confidence (0..1) you want to feed into the engine; default 0.7 if unset */
  confidence?: number;

  /** Arbitrary attributes you may want later (severity, prior, tags, etc.) */
  attrs?: { prior?: number; severity?: number; [k: string]: any };

  /** Free-form tags */
  tags?: string[];
};

export interface FlowNode {
  id: string;
  text: string; // displayed title on the card
  type: 'symptom' | 'question' | 'response'; // card visual type
  x: number;
  y: number;
  timestamp: number;

  // NEW: inline note & structured data for the algorithm
  note?: string;
  data?: NodeData;
}

export interface FlowConnection {
  id: string;
  from: string;
  to: string;
  weight: number; // 0-1 scale
}

// Types for the new interactive flowchart
export interface InteractiveNode {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  colorKey: 'core' | 'red' | 'green' | 'amber' | 'purple';
}

export interface InteractiveEdge {
  id: string;
  from: string;
  to: string;
}

export interface ChatSession {
  id: string;
  name: string;
  timestamp: number;
  messages: Array<{role: string, content: string}>;
  nodes: FlowNode[];
  connections: FlowConnection[];
  // Add interactive flowchart data to sessions
  interactiveNodes: InteractiveNode[];
  interactiveEdges: InteractiveEdge[];
}

function App() {
  const [nodes, setNodes] = useState<FlowNode[]>([]);
  const [connections, setConnections] = useState<FlowConnection[]>([]);
  const [interactiveNodes, setInteractiveNodes] = useState<InteractiveNode[]>([
    { 
      id: `n_${Math.random().toString(36).slice(2, 9)}`, 
      x: 150, 
      y: 100, 
      w: 250, 
      h: 120, 
      text: "Start: Double-click to edit", 
      colorKey: "core" 
    },
  ]);
  const [interactiveEdges, setInteractiveEdges] = useState<InteractiveEdge[]>([]);
  
  const [isReviewMode, setIsReviewMode] = useState(false);
  const [conversationHistory, setConversationHistory] = useState<Array<{role: string, content: string}>>([]);
  const [flowChartMode, setFlowChartMode] = useState<'chat' | 'interactive'>('chat'); // New toggle state
  
  // Existing state for features
  const [history, setHistory] = useState<{
    nodes: FlowNode[], 
    connections: FlowConnection[],
    interactiveNodes: InteractiveNode[],
    interactiveEdges: InteractiveEdge[]
  }[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [selectedPersona, setSelectedPersona] = useState('patient');
  const [chatSessions, setChatSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Enhanced save state to history for undo/redo
  const saveToHistory = (
    newNodes: FlowNode[], 
    newConnections: FlowConnection[],
    newInteractiveNodes?: InteractiveNode[],
    newInteractiveEdges?: InteractiveEdge[]
  ) => {
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push({ 
      nodes: newNodes, 
      connections: newConnections,
      interactiveNodes: newInteractiveNodes || interactiveNodes,
      interactiveEdges: newInteractiveEdges || interactiveEdges
    });
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
  };

  const undo = () => {
    if (historyIndex > 0) {
      setHistoryIndex(historyIndex - 1);
      const previousState = history[historyIndex - 1];
      setNodes(previousState.nodes);
      setConnections(previousState.connections);
      setInteractiveNodes(previousState.interactiveNodes);
      setInteractiveEdges(previousState.interactiveEdges);
    }
  };

  const redo = () => {
    if (historyIndex < history.length - 1) {
      setHistoryIndex(historyIndex + 1);
      const nextState = history[historyIndex + 1];
      setNodes(nextState.nodes);
      setConnections(nextState.connections);
      setInteractiveNodes(nextState.interactiveNodes);
      setInteractiveEdges(nextState.interactiveEdges);
    }
  };

  const addNode = (text: string, type: FlowNode['type']) => {
    const newNode: FlowNode = {
      id: `node-${Date.now()}`,
      text,
      type,
      x: Math.random() * 300,
      y: nodes.length * 80 + 50,
      timestamp: Date.now()
    };
    const newNodes = [...nodes, newNode];
    setNodes(newNodes);
    
    // Manual connection only - no auto-connect
    saveToHistory(newNodes, connections);
  };

  const updateNodes = (newNodes: FlowNode[]) => {
    setNodes(newNodes);
    saveToHistory(newNodes, connections);
  };

  const updateConnections = (newConnections: FlowConnection[]) => {
    setConnections(newConnections);
    saveToHistory(nodes, newConnections);
  };

  // Handlers for interactive flowchart
  const updateInteractiveNodes = (newNodes: InteractiveNode[]) => {
    setInteractiveNodes(newNodes);
    saveToHistory(nodes, connections, newNodes, interactiveEdges);
  };

  const updateInteractiveEdges = (newEdges: InteractiveEdge[]) => {
    setInteractiveEdges(newEdges);
    saveToHistory(nodes, connections, interactiveNodes, newEdges);
  };

  const addMessage = (role: string, content: string) => {
    setConversationHistory(prev => [...prev, { role, content }]);
    
    // Only add nodes if in chat flowchart mode
    if (flowChartMode === 'chat') {
      if (role === 'user') {
        addNode(content, content.includes('?') ? 'question' : 'response');
      } else {
        addNode(content, 'symptom');
      }
    }
  };

  const createNewSession = () => {
    const newSession: ChatSession = {
      id: `session-${Date.now()}`,
      name: `Session ${chatSessions.length + 1}`,
      timestamp: Date.now(),
      messages: [],
      nodes: [],
      connections: [],
      interactiveNodes: [
        { 
          id: `n_${Math.random().toString(36).slice(2, 9)}`, 
          x: 150, 
          y: 100, 
          w: 250, 
          h: 120, 
          text: "Start: Double-click to edit", 
          colorKey: "core" 
        }
      ],
      interactiveEdges: []
    };
    setChatSessions([...chatSessions, newSession]);
    setCurrentSessionId(newSession.id);
    setNodes([]);
    setConnections([]);
    setInteractiveNodes(newSession.interactiveNodes);
    setInteractiveEdges([]);
    setConversationHistory([]);
    setHistory([]);
    setHistoryIndex(-1);
  };

  const switchFlowChartMode = (mode: 'chat' | 'interactive') => {
    setFlowChartMode(mode);
  };

  return (
    <div className="app">
      {/* Glassmorphism background */}
      <div className="glassmorphism-bg"></div>
      
      <div className="app-header">
        <div className="header-left">
          <button 
            className="sidebar-toggle"
            onClick={() => setSidebarOpen(!sidebarOpen)}
          >
            ☰
          </button>
          <h1>Medical Diagnosis Trainer</h1>
        </div>
        
        <div className="header-controls">
          {/* Flowchart mode toggle */}
          <div className="mode-toggle-group">
            <button 
              className={`control-btn ${flowChartMode === 'chat' ? 'active' : ''}`}
              onClick={() => switchFlowChartMode('chat')}
            >
              Chat Flow
            </button>
            <button 
              className={`control-btn ${flowChartMode === 'interactive' ? 'active' : ''}`}
              onClick={() => switchFlowChartMode('interactive')}
            >
              Interactive Flow
            </button>
          </div>
          
          <div className="divider"></div>
          
          <button 
            className="control-btn"
            onClick={undo}
            disabled={historyIndex <= 0}
            title="Undo"
          >
            ↶
          </button>
          <button 
            className="control-btn"
            onClick={redo}
            disabled={historyIndex >= history.length - 1}
            title="Redo"
          >
            ↷
          </button>
          <button 
            className="review-btn"
            onClick={() => setIsReviewMode(!isReviewMode)}
          >
            {isReviewMode ? 'Exit Review' : 'Review Session'}
          </button>
        </div>
      </div>
      
      <div className="app-content">
        <Sidebar 
          isOpen={sidebarOpen}
          sessions={chatSessions}
          currentSessionId={currentSessionId}
          onNewSession={createNewSession}
          onSessionSelect={setCurrentSessionId}
          onClose={() => setSidebarOpen(false)}
        />
        
        {isReviewMode ? (
          <ReviewMode 
            nodes={nodes}
            connections={connections}
            conversationHistory={conversationHistory}
          />
        ) : (
          <div className={`main-content ${flowChartMode === 'interactive' ? 'full-width' : ''}`}>
            {flowChartMode === 'interactive' ? (
              <InteractiveFlowChart 
                nodes={interactiveNodes}
                edges={interactiveEdges}
                onNodeUpdate={updateInteractiveNodes}
                onEdgeUpdate={updateInteractiveEdges}
              />
            ) : (
              <>
                <ChatInterface 
                  onMessage={addMessage}
                  selectedPersona={selectedPersona}
                  onPersonaChange={setSelectedPersona}
                />
                <FlowChart 
                  nodes={nodes}
                  connections={connections}
                  onNodeUpdate={updateNodes}
                  onConnectionUpdate={updateConnections}
                />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default App;