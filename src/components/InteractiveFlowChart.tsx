import React, { useRef, useState, useEffect } from "react";

// Utility function to generate unique IDs
const uid = (prefix = "n") => `${prefix}_${Math.random().toString(36).slice(2, 9)}`;

// Color palette with medical theme
const PALETTE = {
  core: { 
    label: "Core Concept", 
    hex: "#2563eb", 
    bg: "#eff6ff", 
    border: "#2563eb",
    desc: "Core concept / must-know" 
  },
  red: { 
    label: "High Risk", 
    hex: "#dc2626", 
    bg: "#fef2f2", 
    border: "#dc2626",
    desc: "High-stakes / high-yield" 
  },
  green: { 
    label: "Practice", 
    hex: "#16a34a", 
    bg: "#f0fdf4", 
    border: "#16a34a",
    desc: "Practice / worked examples" 
  },
  amber: { 
    label: "Warning", 
    hex: "#d97706", 
    bg: "#fffbeb", 
    border: "#d97706",
    desc: "Watch out / common pitfalls" 
  },
  purple: { 
    label: "Reference", 
    hex: "#9333ea", 
    bg: "#faf5ff", 
    border: "#9333ea",
    desc: "Further reading / references" 
  },
};

interface InteractiveNode {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  colorKey: 'core' | 'red' | 'green' | 'amber' | 'purple';
}

interface InteractiveEdge {
  id: string;
  from: string;
  to: string;
}

interface InteractiveFlowChartProps {
  nodes: InteractiveNode[];
  edges: InteractiveEdge[];
  onNodeUpdate: (nodes: InteractiveNode[]) => void;
  onEdgeUpdate: (edges: InteractiveEdge[]) => void;
}

function InteractiveFlowChart({ nodes, edges, onNodeUpdate, onEdgeUpdate }: InteractiveFlowChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<{id: string, offsetX: number, offsetY: number} | null>(null);
  const [connectMode, setConnectMode] = useState(false);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [viewSize, setViewSize] = useState({ w: 1200, h: 800 });

  // Editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");

  // Animation states
  const [animatingNodes, setAnimatingNodes] = useState(new Set<string>());
  const [animatingEdges, setAnimatingEdges] = useState(new Set<string>());

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const r = () => setViewSize({ w: el.clientWidth, h: el.clientHeight });
    r();
    const obs = new ResizeObserver(r);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      if (!dragging) return;
      e.preventDefault();
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left - dragging.offsetX;
      const y = e.clientY - rect.top - dragging.offsetY;
      const updatedNodes = nodes.map((n) => (n.id === dragging.id ? { ...n, x: Math.max(0, x), y: Math.max(0, y) } : n));
      onNodeUpdate(updatedNodes);
    };
    const handleUp = () => setDragging(null);
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [dragging, nodes, onNodeUpdate]);

  const startDrag = (e: React.PointerEvent, id: string) => {
    if (editingId) return;
    const el = containerRef.current;
    if (!el) return;
    const node = nodes.find((n) => n.id === id);
    if (!node) return;
    const rect = el.getBoundingClientRect();
    const offsetX = e.clientX - rect.left - node.x;
    const offsetY = e.clientY - rect.top - node.y;
    try { 
      if (e.currentTarget && 'setPointerCapture' in e.currentTarget) {
        (e.currentTarget as Element).setPointerCapture(e.pointerId); 
      }
    } catch (err) {}
    setDragging({ id, offsetX, offsetY });
  };

  const onNodeClick = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (editingId) return;
    if (!connectMode) return;
    
    if (!connectFrom) {
      setConnectFrom(id);
      return;
    }
    if (connectFrom === id) {
      setConnectFrom(null);
      return;
    }
    
    // Add edge with animation
    const newEdge = { id: uid("e"), from: connectFrom, to: id };
    onEdgeUpdate([...edges, newEdge]);
    setAnimatingEdges(prev => new Set([...prev, newEdge.id]));
    setConnectFrom(null);
    
    // Remove animation after delay
    setTimeout(() => {
      setAnimatingEdges(prev => {
        const next = new Set(prev);
        next.delete(newEdge.id);
        return next;
      });
    }, 600);
  };

  const addNode = () => {
    const id = uid("n");
    const newNode: InteractiveNode = { 
      id, 
      x: Math.random() * 400 + 100, 
      y: Math.random() * 300 + 100, 
      w: 250, 
      h: 120, 
      text: "New editable note", 
      colorKey: "purple" 
    };
    onNodeUpdate([...nodes, newNode]);
    setAnimatingNodes(prev => new Set([...prev, id]));
    
    // Remove animation after delay
    setTimeout(() => {
      setAnimatingNodes(prev => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }, 500);
  };

  const deleteSelectedNode = (id: string) => {
    // Add exit animation
    setAnimatingNodes(prev => new Set([...prev, `exit-${id}`]));
    
    setTimeout(() => {
      onNodeUpdate(nodes.filter((n) => n.id !== id));
      onEdgeUpdate(edges.filter((e) => e.from !== id && e.to !== id));
      if (editingId === id) { 
        setEditingId(null); 
        setEditingText(""); 
      }
      setAnimatingNodes(prev => {
        const next = new Set(prev);
        next.delete(`exit-${id}`);
        return next;
      });
    }, 300);
  };

  const changeNodeColor = (id: string, key: InteractiveNode['colorKey']) => {
    const updatedNodes = nodes.map((n) => (n.id === id ? { ...n, colorKey: key } : n));
    onNodeUpdate(updatedNodes);
    // Add brief highlight animation
    setAnimatingNodes(prev => new Set([...prev, `color-${id}`]));
    setTimeout(() => {
      setAnimatingNodes(prev => {
        const next = new Set(prev);
        next.delete(`color-${id}`);
        return next;
      });
    }, 400);
  };

  const exportJSON = () => {
    const payload = { nodes, edges };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "medical-flowchart.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const clearEdges = () => {
    onEdgeUpdate([]);
  };

  const getNodeCenter = (n: InteractiveNode) => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 });

  const startEdit = (e: React.MouseEvent, n: InteractiveNode) => {
    e.stopPropagation();
    setEditingId(n.id);
    setEditingText(n.text);
  };

  const saveEdit = () => {
    if (!editingId) return;
    const updatedNodes = nodes.map((n) => (n.id === editingId ? { ...n, text: editingText } : n));
    onNodeUpdate(updatedNodes);
    setEditingId(null);
    setEditingText("");
  };

  const handleEditKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      saveEdit();
    }
    if (e.key === "Escape") {
      setEditingId(null);
      setEditingText("");
    }
  };

  return (
    <div className="interactive-flowchart-container">
      <div className="interactive-flowchart-wrapper">
        {/* Enhanced Sidebar */}
        <div className="interactive-sidebar">
          <div className="interactive-sidebar-header">
            <h3>Medical Flowchart Tools</h3>
            <p>Build your medical knowledge map</p>
          </div>
          
          <div className="interactive-sidebar-content">
            <button 
              onClick={addNode} 
              className="btn-primary"
            >
              + Add New Node
            </button>
            
            <button 
              onClick={() => setConnectMode((c) => !c)} 
              className={`btn-toggle ${connectMode ? 'active' : ''}`}
            >
              {connectMode ? "✓ Connect Mode: ON" : "Connect Nodes"}
            </button>
            
            <div className="btn-group">
              <button 
                onClick={clearEdges} 
                className="btn-danger"
              >
                Clear Links
              </button>
              <button 
                onClick={exportJSON} 
                className="btn-success"
              >
                Export JSON
              </button>
            </div>
          </div>

          <div className="color-palette-section">
            <div className="palette-divider">
              <h4>Color Categories</h4>
              <p>Click the colored dots on nodes to categorize them</p>
              <div className="palette-items">
                {Object.entries(PALETTE).map(([key, p]) => (
                  <div key={key} className="palette-item">
                    <div 
                      className="palette-color" 
                      style={{ backgroundColor: p.hex }}
                    />
                    <div className="palette-info">
                      <div className="palette-label">{p.label}</div>
                      <div className="palette-desc">{p.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="help-section">
              <div className="help-item"><strong>Edit:</strong> Double-click any node to edit text</div>
              <div className="help-item"><strong>Move:</strong> Drag nodes to rearrange layout</div>
              <div className="help-item"><strong>Connect:</strong> Enable connect mode, then click two nodes</div>
              <div className="help-item"><strong>Color:</strong> Use color dots to categorize nodes</div>
            </div>
          </div>
        </div>

        {/* Enhanced Canvas */}
        <div className="interactive-canvas-container" ref={containerRef}>
          {/* SVG layer for edges with smooth animations */}
          <svg 
            className="interactive-svg-layer" 
            viewBox={`0 0 ${viewSize.w} ${viewSize.h}`} 
            preserveAspectRatio="none"
          >
            <defs>
              <marker id="arrow" markerWidth="12" markerHeight="12" refX="12" refY="6" orient="auto">
                <path d="M0,0 L12,6 L0,12 z" fill="#475569" />
              </marker>
              <filter id="glow">
                <feGaussianBlur stdDeviation="3" result="coloredBlur"/>
                <feMerge> 
                  <feMergeNode in="coloredBlur"/>
                  <feMergeNode in="SourceGraphic"/>
                </feMerge>
              </filter>
            </defs>
            
            {edges.map((e) => {
              const from = nodes.find((n) => n.id === e.from);
              const to = nodes.find((n) => n.id === e.to);
              if (!from || !to) return null;
              
              const a = getNodeCenter(from);
              const b = getNodeCenter(to);
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const mx = a.x + dx * 0.5;
              const my = a.y + dy * 0.5 - 50;
              const path = `M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`;
              
              const isAnimating = animatingEdges.has(e.id);
              
              return (
                <g key={e.id}>
                  <path 
                    d={path} 
                    stroke="#475569" 
                    strokeWidth={isAnimating ? "4" : "2"} 
                    fill="none" 
                    markerEnd="url(#arrow)" 
                    opacity={isAnimating ? 0.8 : 0.6}
                    filter={isAnimating ? "url(#glow)" : "none"}
                    className={`edge-path ${isAnimating ? 'animating' : ''}`}
                    style={{
                      strokeDasharray: isAnimating ? "10,5" : "none",
                    }}
                  />
                </g>
              );
            })}
            
            {/* Connection indicator when in connect mode */}
            {connectMode && connectFrom && (() => {
              const from = nodes.find((n) => n.id === connectFrom);
              if (!from) return null;
              const a = getNodeCenter(from);
              const palette = PALETTE[from.colorKey] || PALETTE.core;
              return (
                <circle 
                  cx={a.x} 
                  cy={a.y} 
                  r={12} 
                  fill={palette.hex} 
                  opacity={0.8} 
                  stroke="white" 
                  strokeWidth={3}
                  className="connect-indicator"
                />
              );
            })()}
          </svg>

          {/* Enhanced Nodes with animations */}
          {nodes.map((n) => {
            const palette = PALETTE[n.colorKey] || PALETTE.core;
            const isAnimating = animatingNodes.has(n.id);
            const isExiting = animatingNodes.has(`exit-${n.id}`);
            const isColorChanging = animatingNodes.has(`color-${n.id}`);
            
            return (
              <div
                key={n.id}
                onPointerDown={(e) => startDrag(e, n.id)}
                onClick={(e) => onNodeClick(e, n.id)}
                onDoubleClick={(e) => startEdit(e, n)}
                role="button"
                tabIndex={0}
                style={{ 
                  left: n.x, 
                  top: n.y, 
                  width: n.w, 
                  height: n.h,
                  backgroundColor: palette.bg,
                  borderColor: palette.hex,
                }}
                className={`interactive-node
                  ${isAnimating ? 'node-animating' : ''}
                  ${isExiting ? 'node-exiting' : ''}
                  ${isColorChanging ? 'node-color-changing' : ''}
                  ${editingId === n.id ? 'node-editing' : ''}
                  ${connectMode && connectFrom === n.id ? 'node-connect-source' : ''}
                `}
              >
                <div className="node-content">
                  <div className="node-text-area">
                    {editingId === n.id ? (
                      <textarea
                        autoFocus
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        onBlur={saveEdit}
                        onKeyDown={handleEditKey}
                        className="node-textarea"
                        placeholder="Enter your medical concept..."
                      />
                    ) : (
                      <div className="node-display">
                        <div className="node-text">{n.text}</div>
                        <div className="node-id">#{n.id.slice(0,6)}</div>
                      </div>
                    )}
                  </div>
                  
                  {editingId !== n.id && (
                    <div className="node-controls">
                      <button 
                        title="Delete node" 
                        onClick={(e) => { e.stopPropagation(); deleteSelectedNode(n.id); }} 
                        className="node-delete-btn"
                      >
                        Delete
                      </button>
                      <div className="color-controls">
                        {Object.entries(PALETTE).map(([k, p]) => (
                          <button 
                            key={k} 
                            title={p.label} 
                            onClick={(e) => { e.stopPropagation(); changeNodeColor(n.id, k as InteractiveNode['colorKey']); }} 
                            className={`color-btn ${n.colorKey === k ? 'active' : ''}`}
                            style={{ 
                              backgroundColor: p.hex,
                            }} 
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {/* Enhanced connection mode indicator */}
          {connectMode && (
            <div className="connect-mode-indicator">
              <div className="connect-message">
                {connectFrom ? "🎯 Click target node to create connection" : "📍 Click source node to start connecting"}
              </div>
            </div>
          )}

          {/* Background pattern */}
          <div className="canvas-background" />
        </div>
      </div>
    </div>
  );
}

export default InteractiveFlowChart;