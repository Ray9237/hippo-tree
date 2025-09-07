// src/components/FlowChart.tsx
import React, { useCallback, useMemo, useRef, useState, useEffect } from "react";
import type { FlowNode as BaseFlowNode, FlowConnection } from "../App";
import { getSuggestions, type Suggestion } from "../lib/recommend";
import { autoClassifyAndLink } from "../lib/autolink";
import "./FlowChart.css";
import type { NodeData } from "../App";
import { fetchGuidelines, type Guideline as GL } from "../lib/guidelinesApi";

/** Extend the app's FlowNode locally with optional note & data. */
type FlowNode = BaseFlowNode & { note?: string; data?: NodeData };

type Props = {
  nodes: FlowNode[];
  connections: FlowConnection[];
  onNodeUpdate: (newNodes: FlowNode[]) => void;
  onConnectionUpdate: (newConnections: FlowConnection[]) => void;
};

const TYPE_BG: Record<FlowNode["type"], string> = {
  symptom: "#fee2e2",
  question: "#dcfce7",
  response: "#e0f2fe",
};

// ----- Type guard for the add-node suggestion branch -----
type AddNodeSuggestion = {
  id: string;
  kind: "add-node";
  label: string;
  confidence: number;
  addNode: { type: FlowNode["type"]; text: string };
};
function isAddNodeSuggestion(s: Suggestion): s is AddNodeSuggestion {
  return (s as any)?.kind === "add-node" && !!(s as any)?.addNode;
}

// Node + UI sizing
const NODE_W = 240;
const NODE_H = 80;
const BTN_SIZE = 24;
const NOTE_BTN_RIGHT = 6 + BTN_SIZE + 6;

// Grid
const BASE_GRID_SPACING = 20;

// Zoom limits/step
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 2.0;
const ZOOM_STEP = 0.1;

// Keyboard panning
const PAN_STEP = 80;
const PAN_SHIFT_MULT = 2;
const PAN_ALT_MULT = 0.5;

// World bounds
const WORLD_W = 2400;
const WORLD_H = 1600;

const DRAG_THRESHOLD = 6;

export default function FlowChart({
  nodes,
  connections,
  onNodeUpdate,
  onConnectionUpdate,
}: Props) {
  // --------- local state ---------
  const [summaries, setSummaries] = useState<Record<string, string>>({});

  // link mode (🔗)
  const [linkMode, setLinkMode] = useState(false);
  const [linkSourceId, setLinkSourceId] = useState<string | null>(null);

  // creation panel
  const [showCreate, setShowCreate] = useState(false);
  const [newType, setNewType] = useState<FlowNode["type"]>("symptom");
  const [newText, setNewText] = useState("");

  // inline edit
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");

  // hover reveal
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);

  // drag state
  const dragId = useRef<string | null>(null);
  const dragStart = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragOffset = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const isDragging = useRef(false);

  // zoom & pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const isPanning = useRef(false);
  const panStart = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const panAtStart = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // container & cursor for link preview
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);

  // subtabs state
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);

  // Which editor to show in the right drawer for the active node
  const [drawerMode, setDrawerMode] = useState<"note" | "data">("note");

  // suggestions focus & list + hovered suggestion for preview
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [hoveredSuggestion, setHoveredSuggestion] = useState<Suggestion | null>(null);

  // guidelines (moved into component)
  const [guidelines, setGuidelines] = useState<GL[]>([]);

  // --------- zoom wheel ---------
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const delta = -e.deltaY;
      const next = clamp(zoom + (delta > 0 ? ZOOM_STEP : -ZOOM_STEP), ZOOM_MIN, ZOOM_MAX);
      setZoom(next);
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel as any);
  }, [zoom]);

  // --------- link preview cursor ---------
  useEffect(() => {
    if (!linkMode || !linkSourceId) {
      setCursor(null);
      return;
    }
    const onMove = (e: MouseEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      setCursor({
        x: (e.clientX - rect.left - pan.x) / zoom,
        y: (e.clientY - rect.top - pan.y) / zoom,
      });
    };
    window.addEventListener("mousemove", onMove);
    return () => window.removeEventListener("mousemove", onMove);
  }, [linkMode, linkSourceId, zoom, pan.x, pan.y]);

  // --------- keyboard panning ---------
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isEditable =
        !!target &&
        (target.isContentEditable ||
          tag === "input" ||
          tag === "textarea" ||
          tag === "select");
      if (isEditable) return;

      let step = PAN_STEP;
      if (e.shiftKey) step *= PAN_SHIFT_MULT;
      if (e.altKey) step *= PAN_ALT_MULT;

      if (e.key === "ArrowLeft") {
        setPan((p) => ({ ...p, x: p.x + step }));
        e.preventDefault();
      } else if (e.key === "ArrowRight") {
        setPan((p) => ({ ...p, x: p.x - step }));
        e.preventDefault();
      } else if (e.key === "ArrowUp") {
        setPan((p) => ({ ...p, y: p.y + step }));
        e.preventDefault();
      } else if (e.key === "ArrowDown") {
        setPan((p) => ({ ...p, y: p.y - step }));
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // --------- keep open tabs in sync with nodes ---------
  useEffect(() => {
    const ids = new Set(nodes.map((n) => n.id));
    setOpenTabs((prev) => prev.filter((id) => ids.has(id)));
    setActiveTabId((id) => (id && ids.has(id) ? id : null));
  }, [nodes]);

  // --------- recompute suggestions when focus changes ---------
  useEffect(() => {
    let cancelled = false;
    async function run() {
      if (!focusedNodeId) {
        setSuggestions([]);
        setHoveredSuggestion(null);
        return;
      }
      const focus = nodes.find((n) => n.id === focusedNodeId);
      if (!focus) {
        setSuggestions([]);
        setHoveredSuggestion(null);
        return;
      }
      const sugs = await getSuggestions({ nodes, connections, focus });
      if (!cancelled) {
        setSuggestions(sugs);
        setHoveredSuggestion(null);
      }
    }
    run();
    return () => {
      cancelled = true;
    };
  }, [focusedNodeId, nodes, connections]);

  // --------- fetch Guidelines when focus changes ---------
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function run() {
      if (!focusedNodeId) {
        setGuidelines([]);
        return;
      }
      const focus = nodes.find((n) => n.id === focusedNodeId);
      if (!focus) {
        setGuidelines([]);
        return;
      }
      try {
        const { guidelines: gl } = await fetchGuidelines(
          focusedNodeId,
          nodes,
          connections,
          { signal: controller.signal }
        );
        if (!cancelled) setGuidelines(gl);
      } catch (e) {
        if (!cancelled) setGuidelines([]);
        console.debug("[guidelines] fetch failed:", e);
      }
    }

    run();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [focusedNodeId, nodes, connections]);

  // --------- fetch AI summary when focus changes (lazy import) ---------
  useEffect(() => {
    let cancelled = false;

    async function run() {
      if (!focusedNodeId) return;

      const node = nodes.find((n) => n.id === focusedNodeId);
      if (!node) return;

      // skip if already summarized
      if (summaries[node.id]) return;

      try {
        // lazy import keeps initial render safe
        const { summarizeNode } = await import("../lib/summarizeNode");
        const out = await summarizeNode({
          text: node.text,
          context: node.note ?? "",
          goal: "condense for diagnostic reasoning",
          maxWords: 25,
        });

        if (!cancelled && out?.summary) {
          setSummaries((prev) => ({ ...prev, [node.id]: out.summary }));
        }
      } catch (e) {
        console.warn("[summarizeNode] failed:", e);
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [focusedNodeId, nodes, summaries]);

  /* ===================== Create panel ===================== */
  const openCreate = () => {
    setShowCreate(true);
    setNewType("symptom");
    setNewText("");
  };
  const cancelCreate = () => {
    setShowCreate(false);
    setNewText("");
  };

  const commitCreate = async () => {
    const text = newText.trim() || "New node";
    const tmpId = `node-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const n: FlowNode = {
      id: tmpId,
      text,
      type: newType,
      x: clamp(100 + Math.random() * 300, 0, WORLD_W - NODE_W),
      y: clamp(120 + Math.random() * 150, 0, WORLD_H - NODE_H),
      timestamp: Date.now(),
      note: "",
      data: { confidence: 0.7 },
    };

    // optimistic add
    const optimisticNodes = [...nodes, n];
    onNodeUpdate(optimisticNodes);

    // classify, embed, soft-link
    const linked = await autoClassifyAndLink(n.id, optimisticNodes, connections, {
      topK: 4,
      minCos: 0.15,
      temperature: 0.35,
    });

    // merge metadata patches
    const mergedNodes = mergePatchedNodes(optimisticNodes, linked.nodes as any);
    onNodeUpdate(mergedNodes);
    onConnectionUpdate(linked.connections);

    setShowCreate(false);
    setNewText("");
  };

  /* ===================== Linking ===================== */
  const toggleLinkMode = () => {
    if (linkMode) {
      setLinkSourceId(null);
      setCursor(null);
    }
    setLinkMode((v) => !v);
  };

  /* ===================== Panning (empty canvas drag) ===================== */
  const onPanMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if (linkMode) return;
    if (e.currentTarget !== e.target) return; // bare canvas only
    isPanning.current = true;
    panStart.current = { x: e.clientX, y: e.clientY };
    panAtStart.current = { ...pan };
    window.addEventListener("mousemove", onPanMouseMove);
    window.addEventListener("mouseup", onPanMouseUp);
    e.preventDefault();
  };
  const onPanMouseMove = (e: MouseEvent) => {
    if (!isPanning.current) return;
    const dx = e.clientX - panStart.current.x;
    const dy = e.clientY - panStart.current.y;
    setPan({ x: panAtStart.current.x + dx, y: panAtStart.current.y + dy });
  };
  const onPanMouseUp = () => {
    isPanning.current = false;
    window.removeEventListener("mousemove", onPanMouseMove);
    window.removeEventListener("mouseup", onPanMouseUp);
  };

  /* ===================== Dragging ===================== */
  const onMouseDownNode = (e: React.MouseEvent, id: string) => {
    if (editingNodeId === id) return;
    if (e.button !== 0) return;
    const n = nodes.find((x) => x.id === id);
    const rect = containerRef.current?.getBoundingClientRect();
    if (!n || !rect) return;

    dragId.current = id;
    dragStart.current = { x: e.clientX, y: e.clientY };
    dragOffset.current = {
      x: (e.clientX - rect.left - pan.x) / zoom - n.x,
      y: (e.clientY - rect.top - pan.y) / zoom - n.y,
    };
    isDragging.current = false;

    window.addEventListener("mousemove", onMouseMoveWindow);
    window.addEventListener("mouseup", onMouseUpWindow);
  };

  const onMouseMoveWindow = (e: MouseEvent) => {
    if (!dragId.current) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const dx0 = e.clientX - dragStart.current.x;
    const dy0 = e.clientY - dragStart.current.y;
    if (!isDragging.current && Math.hypot(dx0, dy0) >= DRAG_THRESHOLD) {
      isDragging.current = true;
    }

    const id = dragId.current;
    let nx = (e.clientX - rect.left - pan.x) / zoom - dragOffset.current.x;
    let ny = (e.clientY - rect.top - pan.y) / zoom - dragOffset.current.y;

    nx = clamp(nx, 0, WORLD_W - NODE_W);
    ny = clamp(ny, 0, WORLD_H - NODE_H);

    onNodeUpdate(nodes.map((n) => (n.id === id ? { ...n, x: nx, y: ny } : n)));
  };

  const onMouseUpWindow = () => {
    const droppedId = dragId.current;
    dragId.current = null;
    window.removeEventListener("mousemove", onMouseMoveWindow);
    window.removeEventListener("mouseup", onMouseUpWindow);

    if (droppedId) {
      const dropped = nodes.find((n) => n.id === droppedId);
      if (dropped) {
        const others = nodes.filter((n) => n.id !== droppedId);
        const { nx, ny } = findFreeSlot(dropped.x, dropped.y, others);
        if (nx !== dropped.x || ny !== dropped.y) {
          onNodeUpdate(nodes.map((n) => (n.id === droppedId ? { ...n, x: nx, y: ny } : n)));
        }
      }
    }

    setTimeout(() => {
      isDragging.current = false;
    }, 0);
  };

  /* ===================== Click for linking / focusing ===================== */
  const onClickNode = (id: string) => {
    if (isDragging.current) return;

    if (linkMode) {
      if (editingNodeId) return;
      if (!linkSourceId) {
        setLinkSourceId(id);
        return;
      }
      if (linkSourceId === id) {
        setLinkSourceId(null);
        return;
      }
      const newConn: FlowConnection = {
        id: `edge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        from: linkSourceId!,
        to: id,
        weight: 0.5,
      };
      onConnectionUpdate([...connections, newConn]);
      setLinkSourceId(null);
      return;
    }

    setFocusedNodeId(id);
  };

  /* ===================== Inline edit ===================== */
  const startEdit = (id: string, text: string) => {
    setEditingNodeId(id);
    setEditText(text);
  };
  const commitRename = (id: string) => {
    const t = editText.trim();
    if (t && t !== nodes.find((n) => n.id === id)?.text) {
      onNodeUpdate(nodes.map((n) => (n.id === id ? { ...n, text: t } : n)));
    }
    setEditingNodeId(null);
    setEditText("");
  };

  /* ===================== Delete ===================== */
  const deleteNode = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    e.preventDefault();
    const prunedNodes = nodes.filter((n) => n.id !== id);
    const prunedEdges = connections.filter((c) => c.from !== id && c.to !== id);
    onNodeUpdate(prunedNodes);
    onConnectionUpdate(prunedEdges);
    if (linkSourceId === id) setLinkSourceId(null);

    setOpenTabs((tabs) => tabs.filter((t) => t !== id));
    setActiveTabId((aid) => (aid === id ? null : aid));

    if (focusedNodeId === id) {
      setFocusedNodeId(null);
      setSuggestions([]);
      setHoveredSuggestion(null);
    }
  };

  const deleteEdge = (e: React.MouseEvent, edgeId: string) => {
    e.stopPropagation();
    e.preventDefault();
    onConnectionUpdate(connections.filter((c) => c.id !== edgeId));
  };

  /* ===================== Geometry ===================== */
  const nodeById = useCallback(
    (id: string) => {
      const found = nodes.find((n) => n.id === id);
      if (!found) console.warn("nodeById: no node found for", id, "among", nodes.map(n => n.id));
      return found;
    },
    [nodes]
  );
  const centerOf = (n: FlowNode) => ({ x: n.x + NODE_W / 2, y: n.y + NODE_H / 2 });

  const edges = useMemo(() => {
    const out: Array<{
      id: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      weight: number;
    }> = [];
    for (const e of connections) {
      const a = nodeById(e.from);
      const b = nodeById(e.to);
      if (!a || !b) continue;
      const A = centerOf(a);
      const B = centerOf(b);
      out.push({
        id: e.id,
        x1: A.x,
        y1: A.y,
        x2: B.x,
        y2: B.y,
        weight: e.weight ?? 0.5,
      });
    }
    return out;
  }, [connections, nodeById]);

  const previewPath = useMemo(() => {
    if (!linkMode || !linkSourceId || !cursor) return null;
    const src = nodeById(linkSourceId);
    if (!src) return null;
    const A = centerOf(src);
    const mx = (A.x + cursor.x) / 2;
    return `M ${A.x},${A.y} C ${mx},${A.y} ${mx},${cursor.y} ${cursor.x},${cursor.y}`;
  }, [linkMode, linkSourceId, cursor, nodeById]);

  const edgeButtons = useMemo(() => {
    return edges.map((e) => {
      const mx = (e.x1 + e.x2) / 2;
      const c1 = { x: mx, y: e.y1 };
      const c2 = { x: mx, y: e.y2 };
      const p = cubicPoint({ x: e.x1, y: e.y1 }, c1, c2, { x: e.x2, y: e.y2 }, 0.5);
      return { id: e.id, x: p.x, y: p.y };
    });
  }, [edges]);

  /* ===================== Zoom & Grid ===================== */
  const zoomIn = () => setZoom((z) => clamp(z + ZOOM_STEP, ZOOM_MIN, ZOOM_MAX));
  const zoomOut = () => setZoom((z) => clamp(z - ZOOM_STEP, ZOOM_MIN, ZOOM_MAX));
  const zoomReset = () => setZoom(1);

  const gridBackground = useMemo(() => {
    const step = Math.max(8, BASE_GRID_SPACING * zoom);
    return (
      `repeating-linear-gradient(0deg, rgba(148,163,184,.25) 0 1px, transparent 1px ${step}px),` +
      `repeating-linear-gradient(90deg, rgba(148,163,184,.25) 0 1px, transparent 1px ${step}px)`
    );
  }, [zoom]);

  /* ===================== Subtab helpers ===================== */
  const openSubtab = (nodeId: string) => {
    setOpenTabs((tabs) => (tabs.includes(nodeId) ? tabs : [...tabs, nodeId]));
    setActiveTabId(nodeId);
  };

  const closeSubtab = (nodeId: string) => {
    setOpenTabs((tabs) => {
      const next = tabs.filter((t) => t !== nodeId);
      if (activeTabId === nodeId) setActiveTabId(next.length ? next[next.length - 1] : null);
      return next;
    });
  };

  const activeNode = activeTabId ? nodeById(activeTabId) : null;
  useEffect(() => {
    if (activeTabId) {
      console.log("Drawer rendering for activeTabId:", activeTabId, "node:", activeNode);
    }
  }, [activeTabId, activeNode]);

  /* ===================== Apply suggestion ===================== */
  const applySuggestion = (s: Suggestion) => {
    const focus = focusedNodeId ? nodes.find((n) => n.id === focusedNodeId) : null;
    if (!focus) return;

    if (isAddNodeSuggestion(s)) {
      const focusNode = nodes.find((n) => n.id === focusedNodeId);
      if (!focusNode) return;

      const { nx, ny } = placeNear(focusNode, nodes);
      const id = `node-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newNode: FlowNode = {
        id,
        text: s.addNode.text,
        type: s.addNode.type,
        x: nx,
        y: ny,
        timestamp: Date.now(),
        note: "",
        data: { confidence: Math.max(0.5, Math.min(0.95, s.confidence)) },
      };

      // optimistic insert
      const optimisticNodes = [...nodes, newNode];
      onNodeUpdate(optimisticNodes);

      // link to focus first
      const baseConnections = [
        ...connections,
        {
          id: `edge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          from: focusNode.id,
          to: id,
          weight: Math.max(0.3, Math.min(1, s.confidence)),
        },
      ];

      // then auto-classify/soft-link to others
      autoClassifyAndLink(id, optimisticNodes, baseConnections, {
        topK: 3,
        minCos: 0.18,
        temperature: 0.4,
      }).then((linked) => {
        const mergedNodes = mergePatchedNodes(optimisticNodes, linked.nodes as any);
        onNodeUpdate(mergedNodes);
        onConnectionUpdate(linked.connections);
      });

      return;
    }

    if ((s as any)?.kind === "link-to" && (s as any)?.linkToId) {
      const linkToId = (s as any).linkToId as string;
      const exists = connections.some((c) => c.from === focus.id && c.to === linkToId);
      if (!exists) {
        onConnectionUpdate([
          ...connections,
          {
            id: `edge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            from: focus.id,
            to: linkToId,
            weight: Math.max(0.3, (s as any).confidence ?? 0.5),
          },
        ]);
      }
      return;
    }

    if ((s as any)?.kind === "set-weight" && (s as any)?.weight != null) {
      const weight = Number((s as any).weight);
      const updated = connections.map((c) =>
        c.from === focus.id || c.to === focus.id ? { ...c, weight } : c
      );
      onConnectionUpdate(updated);
      return;
    }
  };

  /* ===================== Apply guideline (moved inside) ===================== */
  const applyGuideline = (g: GL) => {
    const focus = focusedNodeId ? nodes.find((n) => n.id === focusedNodeId) : null;
    if (!focus) return;

    // If guideline points to an existing node, link it; else create a new question node with g.text
    const target = nodes.find((n) => n.id === g.nodeId) || null;

    if (target) {
      const already = connections.some((c) => c.from === focus.id && c.to === target.id);
      if (!already) {
        onConnectionUpdate([
          ...connections,
          {
            id: `edge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            from: focus.id,
            to: target.id,
            weight: Math.max(0.3, Math.min(1, g.relevance || 0.6)),
          },
        ]);
      }
      return;
    }

    // else, add a concise question node near focus
    const { nx, ny } = placeNear(focus, nodes);
    const id = `node-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newNode: FlowNode = {
      id,
      text: g.text || "Next step",
      type: "question",
      x: nx,
      y: ny,
      timestamp: Date.now(),
      note: "",
      data: { confidence: Math.max(0.5, Math.min(0.95, g.relevance || 0.65)) },
    };

    const optimisticNodes = [...nodes, newNode];
    onNodeUpdate(optimisticNodes);

    const baseConnections = [
      ...connections,
      {
        id: `edge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        from: focus.id,
        to: id,
        weight: Math.max(0.3, Math.min(1, g.relevance || 0.7)),
      },
    ];

    // keep auto-classify/soft-link behavior consistent
    autoClassifyAndLink(id, optimisticNodes, baseConnections, {
      topK: 3,
      minCos: 0.18,
      temperature: 0.4,
    }).then((linked) => {
      const mergedNodes = mergePatchedNodes(optimisticNodes, linked.nodes as any);
      onNodeUpdate(mergedNodes);
      onConnectionUpdate(linked.connections);
    });
  };

  const activeFontStack =
    'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial';

  return (
    <div
      className="flowchart-container"
      style={{
        position: "relative",
        zIndex: 0,
        width: "50%",
        padding: "16px",
        background: "#f8fafc",
        borderLeft: "1px solid rgba(0,0,0,0.06)",
        display: "flex",
        flexDirection: "column",
        gap: 12,
        fontFamily: activeFontStack,
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          justifyContent: "space-between",
        }}
      >
        <div style={{ fontWeight: 700, fontSize: 18 }}>Diagnostic Flow</div>

        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {/* Zoom controls */}
          <div
            style={{
              display: "flex",
              gap: 6,
              alignItems: "center",
              background: "#ffffff",
              border: "1px solid #e5e7eb",
              borderRadius: 10,
              padding: "2px 6px",
            }}
          >
            <button onClick={zoomOut} style={btnStyle("#94a3b8")} title="Zoom out">
              −
            </button>
            <div style={{ fontSize: 12, minWidth: 52, textAlign: "center" }}>
              {(zoom * 100).toFixed(0)}%
            </div>
            <button onClick={zoomIn} style={btnStyle("#94a3b8")} title="Zoom in">
              +
            </button>
            <button onClick={zoomReset} style={btnStyle("#94a3b8")} title="Reset zoom">
              100%
            </button>
          </div>

          <button onClick={openCreate} style={btnStyle("#10b981")} title="Add node">
            + Node
          </button>

          <button
            onClick={toggleLinkMode}
            style={btnStyle("#2563eb", linkMode)}
            title={linkMode ? "Exit link mode" : "Link nodes"}
          >
            🔗
          </button>
        </div>
      </div>

      {/* Legend */}
      <div style={{ display: "flex", gap: 16, color: "#475569", fontSize: 14 }}>
        <LegendDot color="#ef4444" label="Symptoms" />
        <LegendDot color="#10b981" label="Questions" />
        <LegendDot color="#0ea5e9" label="Responses" />
      </div>

      {/* Create panel */}
      {showCreate && (
        <div
          style={{
            display: "flex",
            gap: 12,
            alignItems: "center",
            background: "#ffffff",
            border: "1px solid #e5e7eb",
            borderRadius: 12,
            padding: 12,
            boxShadow: "0 10px 16px rgba(0,0,0,0.06), 0 1px 2px rgba(0,0,0,0.04)",
          }}
        >
          <div style={{ fontWeight: 600, marginRight: 8 }}>Flow chart customization</div>

          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <label style={segLabelStyle(newType === "symptom")}>
              <input type="radio" name="newType" value="symptom" checked={newType === "symptom"} onChange={() => setNewType("symptom")} style={{ display: "none" }} />
              Symptom
            </label>
            <label style={segLabelStyle(newType === "question")}>
              <input type="radio" name="newType" value="question" checked={newType === "question"} onChange={() => setNewType("question")} style={{ display: "none" }} />
              Question
            </label>
            <label style={segLabelStyle(newType === "response")}>
              <input type="radio" name="newType" value="response" checked={newType === "response"} onChange={() => setNewType("response")} style={{ display: "none" }} />
              Response
            </label>
          </div>

          <input
            placeholder="Node title…"
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitCreate();
              }
            }}
            style={{
              border: "1px solid #e5e7eb",
              borderRadius: 8,
              padding: "8px 10px",
              minWidth: 220,
              outline: "none",
            }}
          />

          <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            <button onClick={commitCreate} style={btnStyle("#10b981", true)}>
              Add
            </button>
            <button onClick={cancelCreate} style={btnStyle("#94a3b8")}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Canvas */}
      <div
        ref={containerRef}
        onMouseDown={onPanMouseDown}
        style={{
          position: "relative",
          flex: 1,
          minHeight: 420,
          backgroundColor: "#ffffff",
          backgroundImage: gridBackground,
          borderRadius: 12,
          boxShadow: "0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04)",
          overflow: "hidden",
          cursor: linkMode ? "crosshair" : isPanning.current ? "grabbing" : "default",
        }}
      >
        {/* Scaled + Panned content layer */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: "0 0",
          }}
        >
          {/* World bounds */}
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: WORLD_W,
              height: WORLD_H,
              border: "2px solid #000",
              borderRadius: 12,
              pointerEvents: "none",
              boxSizing: "border-box",
            }}
          />

          {/* SVG edges */}
          <svg
            width={WORLD_W}
            height={WORLD_H}
            viewBox={`0 0 ${WORLD_W} ${WORLD_H}`}
            style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none" }}
          >
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="10" markerHeight="10" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
              </marker>
            </defs>

            {edges.map((e) => {
              const stroke = weightToColor(e.weight);
              const sw = 1 + e.weight * 4;
              const mx = (e.x1 + e.x2) / 2;
              const d = `M ${e.x1},${e.y1} C ${mx},${e.y1} ${mx},${e.y2} ${e.x2},${e.y2}`;
              return <path key={e.id} d={d} stroke={stroke} strokeWidth={sw} fill="none" markerEnd="url(#arrow)" />;
            })}

            {previewPath && (
              <path d={previewPath} stroke="#2563eb" strokeWidth={2} fill="none" strokeDasharray="4 4" />
            )}
          </svg>

          {/* Edge delete buttons */}
          {edgeButtons.map((b) => (
            <div
              key={`edge-wrap-${b.id}`}
              onMouseEnter={() => setHoveredEdgeId(b.id)}
              onMouseLeave={() => setHoveredEdgeId((h) => (h === b.id ? null : h))}
              style={{
                position: "absolute",
                left: b.x,
                top: b.y,
                transform: "translate(-50%, -50%)",
                width: BTN_SIZE,
                height: BTN_SIZE,
                zIndex: 2,
                pointerEvents: "auto",
              }}
              aria-hidden
            >
              <button
                onClick={(e) => deleteEdge(e, b.id)}
                title="Delete connection"
                style={{
                  width: "100%",
                  height: "100%",
                  borderRadius: "9999px",
                  border: "1px solid #ef4444",
                  background: "#fff",
                  color: "#ef4444",
                  fontSize: 14,
                  fontWeight: 700,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "0 6px 12px rgba(0,0,0,0.08)",
                  cursor: "pointer",
                  padding: 0,
                  opacity: hoveredEdgeId === b.id ? 1 : 0,
                  transform: hoveredEdgeId === b.id ? "scale(1)" : "scale(0.9)",
                  transition: "opacity 120ms ease, transform 120ms ease",
                  pointerEvents: hoveredEdgeId === b.id ? "auto" : "none",
                }}
              >
                ×
              </button>
            </div>
          ))}

          {/* Nodes */}
          {nodes.map((n) => {
            const selected = linkMode && linkSourceId === n.id;
            const isEditing = editingNodeId === n.id;
            const hovered = hoveredNodeId === n.id;
            const isFocused = focusedNodeId === n.id;

            return (
              <div
                key={n.id}
                onMouseEnter={() => setHoveredNodeId(n.id)}
                onMouseLeave={() => setHoveredNodeId((h) => (h === n.id ? null : h))}
                onMouseDown={(e) => onMouseDownNode(e, n.id)}
                onClick={() => onClickNode(n.id)}
                style={{
                  position: "absolute",
                  left: n.x,
                  top: n.y,
                  width: NODE_W,
                  padding: 10,
                  borderRadius: 12,
                  border: isFocused ? "2px solid #0ea5e9" : selected ? "2px solid #2563eb" : "1px solid #e5e7eb",
                  background: TYPE_BG[n.type],
                  boxShadow: "0 10px 16px rgba(0,0,0,0.06)",
                  cursor: linkMode || isEditing ? "crosshair" : "grab",
                  userSelect: "none",
                  zIndex: 3,
                }}
              >
                {/* Note button */}
                <button
                  onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); }}
                  onClick={(e) => { e.stopPropagation(); e.preventDefault(); setDrawerMode("note"); openSubtab(n.id); }}
                  title="Open details"
                  style={{
                    position: "absolute",
                    right: NOTE_BTN_RIGHT,
                    top: 6,
                    width: BTN_SIZE,
                    height: BTN_SIZE,
                    borderRadius: "9999px",
                    border: "1px solid #64748b",
                    background: "#fff",
                    color: "#334155",
                    fontSize: 14,
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "0 4px 8px rgba(0,0,0,0.08)",
                    cursor: "pointer",
                    padding: 0,
                    pointerEvents: "auto",
                    opacity: hovered ? 1 : 0.85,
                    transform: hovered ? "scale(1)" : "scale(0.98)",
                    transition: "opacity 120ms ease, transform 120ms ease",
                    zIndex: 4,
                  }}
                >
                  🗒️
                </button>

                {/* Data button */}
                <button
                  onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); }}
                  onClick={(e) => { e.stopPropagation(); e.preventDefault(); setDrawerMode("data"); openSubtab(n.id); }}
                  title="Open data"
                  style={{
                    position: "absolute",
                    right: NOTE_BTN_RIGHT + BTN_SIZE + 6,
                    top: 6,
                    width: BTN_SIZE,
                    height: BTN_SIZE,
                    borderRadius: "9999px",
                    border: "1px solid #0ea5e9",
                    background: "#fff",
                    color: "#0369a1",
                    fontSize: 14,
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "0 4px 8px rgba(0,0,0,0.08)",
                    cursor: "pointer",
                    padding: 0,
                    pointerEvents: "auto",
                    opacity: hovered ? 1 : 0.85,
                    transform: hovered ? "scale(1)" : "scale(0.98)",
                    transition: "opacity 120ms ease, transform 120ms ease",
                    zIndex: 4,
                  }}
                >
                  🧠
                </button>

                {/* Node delete */}
                <button
                  onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); }}
                  onClick={(e) => { e.stopPropagation(); e.preventDefault(); deleteNode(e, n.id); }}
                  title="Delete node"
                  style={{
                    position: "absolute",
                    right: 6,
                    top: 6,
                    width: BTN_SIZE,
                    height: BTN_SIZE,
                    borderRadius: "9999px",
                    border: "1px solid #ef4444",
                    background: "#fff",
                    color: "#ef4444",
                    fontSize: 14,
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "0 4px 8px rgba(0,0,0,0.08)",
                    cursor: "pointer",
                    padding: 0,
                    opacity: hovered ? 1 : 0.85,
                    transform: hovered ? "scale(1)" : "scale(0.98)",
                    transition: "opacity 120ms ease, transform 120ms ease",
                    zIndex: 4,
                  }}
                >
                  ×
                </button>

                <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 4, textTransform: "capitalize" }}>
                  {n.type}
                </div>

                {/* text area */}
                {!isEditing ? (
                  <div
                    onMouseDown={(e) => { if (!linkMode) e.stopPropagation(); }}
                    onClick={(e) => { if (linkMode) return; e.stopPropagation(); startEdit(n.id, n.text); }}
                    style={{
                      fontSize: 14,
                      fontWeight: 600,
                      lineHeight: 1.3,
                      whiteSpace: "pre-wrap",
                      cursor: linkMode ? "crosshair" : "text",
                      height: NODE_H - 28,
                    }}
                  >
                    {n.text}
                    {summaries[n.id] && (
                      <div style={{ fontSize: 12, opacity: 0.65, marginTop: 4 }}>
                        {summaries[n.id]}
                      </div>
                    )}
                  </div>
                ) : (
                  <input
                    autoFocus
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onBlur={() => commitRename(n.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitRename(n.id);
                      if (e.key === "Escape") {
                        setEditingNodeId(null);
                        setEditText("");
                      }
                    }}
                    style={{
                      width: "100%",
                      fontSize: 14,
                      fontWeight: 600,
                      lineHeight: 1.3,
                      border: "1px solid #cbd5e1",
                      borderRadius: 8,
                      padding: "6px 8px",
                      outline: "none",
                    }}
                  />
                )}
              </div>
            );
          })}
          {/* Ghost preview node (on suggestion hover) */}
          {focusedNodeId &&
            hoveredSuggestion &&
            isAddNodeSuggestion(hoveredSuggestion) && (() => {
              const focus = nodeById(focusedNodeId);
              if (!focus) return null;
              const { nx, ny } = placeNear(focus, nodes);
              return (
                <div
                  style={{
                    position: "absolute",
                    left: nx,
                    top: ny,
                    width: NODE_W,
                    padding: 10,
                    borderRadius: 12,
                    border: "2px dashed #2563eb",
                    background: TYPE_BG[hoveredSuggestion.addNode.type],
                    opacity: 0.35,
                    pointerEvents: "none",
                    boxShadow: "0 8px 12px rgba(37,99,235,0.12)",
                  }}
                >
                  <div style={{ fontSize: 12, opacity: 0.6, marginBottom: 4, textTransform: "capitalize" }}>
                    {hoveredSuggestion.addNode.type}
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>
                    {hoveredSuggestion.addNode.text}
                  </div>
                </div>
              );
            })()}
        </div>

        {/* ---------- Subtabs Drawer (top-right) ---------- */}
        {openTabs.length > 0 && (
          <div
            style={{
              position: "absolute",
              top: 8,
              right: 8,
              bottom: 8,
              width: "min(25%, 380px)",
              background: "#ffffff",
              border: "1px solid #e5e7eb",
              borderRadius: 12,
              boxShadow: "0 20px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1)",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              zIndex: 1000,
            }}
          >
            {/* Tab bar */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 8px 6px",
                borderBottom: "1px solid #e5e7eb",
                overflowX: "auto",
                whiteSpace: "nowrap",
              }}
            >
              {openTabs.map((id) => {
                const node = nodeById(id);
                const active = id === activeTabId;
                const title = node?.text || "Untitled";
                return (
                  <div
                    key={id}
                    onClick={() => setActiveTabId(id)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      maxWidth: 220,
                      gap: 6,
                      padding: "6px 10px",
                      borderRadius: 8,
                      border: `1px solid ${active ? "#2563eb" : "#e5e7eb"}`,
                      background: active ? "#eff6ff" : "#fff",
                      cursor: "pointer",
                    }}
                    title={title}
                  >
                    <span
                      style={{
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        fontSize: 13,
                        fontWeight: 600,
                        color: active ? "#1e40af" : "#0f172a",
                      }}
                    >
                      {title}
                    </span>
                    <button
                      onClick={(e) => { e.stopPropagation(); closeSubtab(id); }}
                      title="Close tab"
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 999,
                        border: "1px solid #e5e7eb",
                        background: "#fff",
                        color: "#334155",
                        fontSize: 12,
                        lineHeight: 1,
                        display: "grid",
                        placeItems: "center",
                        cursor: "pointer",
                      }}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
              <div style={{ marginLeft: "auto" }} />
              <button
                onClick={() => { setOpenTabs([]); setActiveTabId(null); }}
                title="Close drawer"
                style={{
                  borderRadius: 8,
                  border: "1px solid #e5e7eb",
                  background: "#fff",
                  padding: "6px 8px",
                  cursor: "pointer",
                }}
              >
                Hide
              </button>
            </div>

            {/* Active tab content */}
            {activeNode ? (
              <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
                {/* Title bar */}
                <div style={{ padding: "10px 12px", borderBottom: "1px solid #f1f5f9", fontWeight: 700, color: "#0f172a" }}>
                  {activeNode.text || "Untitled"}
                </div>

                {/* Body: Note/Data modes */}
                <div style={{ flex: 1, padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", gap: 8, marginBottom: 4 }}>
                    <button
                      onClick={() => setDrawerMode("note")}
                      style={{
                        padding: "6px 10px",
                        borderRadius: 8,
                        border: drawerMode === "note" ? "1px solid #2563eb" : "1px solid #e5e7eb",
                        background: drawerMode === "note" ? "#eff6ff" : "#fff",
                        cursor: "pointer",
                        fontSize: 12,
                        fontWeight: 600,
                      }}
                    >
                      🗒️ Note
                    </button>
                    <button
                      onClick={() => setDrawerMode("data")}
                      style={{
                        padding: "6px 10px",
                        borderRadius: 8,
                        border: drawerMode === "data" ? "1px solid #0ea5e9" : "1px solid #e5e7eb",
                        background: drawerMode === "data" ? "#ecfeff" : "#fff",
                        cursor: "pointer",
                        fontSize: 12,
                        fontWeight: 600,
                      }}
                    >
                      🧠 Data
                    </button>
                  </div>

                  {drawerMode === "note" ? (
                    <textarea
                      value={activeNode.note ?? ""}
                      onChange={(e) =>
                        onNodeUpdate(
                          nodes.map((n) => (n.id === activeNode.id ? { ...n, note: e.target.value } : n))
                        )
                      }
                      placeholder="Write details for this node…"
                      style={{
                        width: "100%",
                        height: "100%",
                        resize: "none",
                        border: "1px solid #e5e7eb",
                        borderRadius: 8,
                        padding: "10px 12px",
                        outline: "none",
                        fontSize: 14,
                        lineHeight: 1.4,
                      }}
                    />
                  ) : (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                      {/* conceptId */}
                      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span style={{ fontSize: 12, color: "#475569", fontWeight: 600 }}>Concept ID</span>
                        <input
                          value={activeNode.data?.conceptId ?? ""}
                          onChange={(e) => {
                            const v = e.target.value.trim();
                            onNodeUpdate(
                              nodes.map((n) =>
                                n.id === activeNode.id ? { ...n, data: { ...(n.data ?? {}), conceptId: v } } : n
                              )
                            );
                          }}
                          placeholder="e.g., symptom.fever"
                          style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: "8px 10px", outline: "none" }}
                        />
                      </label>

                      {/* nodeType */}
                      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span style={{ fontSize: 12, color: "#475569", fontWeight: 600 }}>Node Type</span>
                        <select
                          value={activeNode.data?.nodeType ?? ""}
                          onChange={(e) => {
                            const v = (e.target.value || undefined) as NodeData["nodeType"];
                            onNodeUpdate(
                              nodes.map((n) =>
                                n.id === activeNode.id ? { ...n, data: { ...(n.data ?? {}), nodeType: v } } : n
                              )
                            );
                          }}
                          style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: "8px 10px", outline: "none" }}
                        >
                          <option value="">—</option>
                          <option value="Symptom">Symptom</option>
                          <option value="Diagnosis">Diagnosis</option>
                          <option value="RiskFactor">RiskFactor</option>
                          <option value="Test">Test</option>
                          <option value="Mechanism">Mechanism</option>
                          <option value="Concept">Concept</option>
                        </select>
                      </label>

                      {/* findingState */}
                      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span style={{ fontSize: 12, color: "#475569", fontWeight: 600 }}>Finding State</span>
                        <select
                          value={activeNode.data?.findingState ?? "unknown"}
                          onChange={(e) => {
                            const v = e.target.value as "present" | "absent" | "unknown";
                            onNodeUpdate(
                              nodes.map((n) =>
                                n.id === activeNode.id ? { ...n, data: { ...(n.data ?? {}), findingState: v } } : n
                              )
                            );
                          }}
                          style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: "8px 10px", outline: "none" }}
                        >
                          <option value="unknown">Unknown</option>
                          <option value="present">Present</option>
                          <option value="absent">Absent</option>
                        </select>
                      </label>

                      {/* confidence */}
                      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span style={{ fontSize: 12, color: "#475569", fontWeight: 600 }}>Confidence (0–1)</span>
                        <input
                          type="number"
                          step="0.05"
                          min="0"
                          max="1"
                          value={activeNode.data?.confidence ?? 0.7}
                          onChange={(e) => {
                            const v = Math.max(0, Math.min(1, Number(e.target.value)));
                            onNodeUpdate(
                              nodes.map((n) =>
                                n.id === activeNode.id ? { ...n, data: { ...(n.data ?? {}), confidence: v } } : n
                              )
                            );
                          }}
                          style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: "8px 10px", outline: "none" }}
                        />
                      </label>

                      {/* tags */}
                      <label style={{ display: "flex", flexDirection: "column", gap: 6, gridColumn: "1 / span 2" }}>
                        <span style={{ fontSize: 12, color: "#475569", fontWeight: 600 }}>Tags (comma-separated)</span>
                        <input
                          value={(activeNode.data?.tags ?? []).join(", ")}
                          onChange={(e) => {
                            const arr = e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean);
                            onNodeUpdate(
                              nodes.map((n) =>
                                n.id === activeNode.id ? { ...n, data: { ...(n.data ?? {}), tags: arr } } : n
                              )
                            );
                          }}
                          placeholder="fever, acute, upper-respiratory"
                          style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: "8px 10px", outline: "none" }}
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div style={{ padding: 16, color: "#64748b" }}>No tab selected.</div>
            )}
          </div>
        )}

        {/* Fixed, constant-size link helper (screen bottom-left) */}
        {linkMode && (
          <div
            style={{
              position: "fixed",
              left: 16,
              bottom: 16,
              background: "rgba(37,99,235,0.08)",
              border: "1px solid rgba(37,99,235,0.35)",
              color: "#1e40af",
              padding: "8px 10px",
              borderRadius: 10,
              fontSize: 12,
              pointerEvents: "none",
              zIndex: 9999,
            }}
          >
            {linkSourceId ? "Select a target node…" : "Select a source node…"}
          </div>
        )}

        {/* Bottom Suggestion + Guidelines Dock */}
        {focusedNodeId && (suggestions.length > 0 || guidelines.length > 0) && (
          <div
            className="suggestion-dock"
            style={{
              position: "absolute",
              left: 16,
              right: 16,
              bottom: 16,
              zIndex: 9,
              pointerEvents: "none",
            }}
          >
            <div
              className="suggestion-dock__inner"
              style={{
                pointerEvents: "auto",
                display: "flex",
                alignItems: "center",
                gap: 10,
                background:
                  "linear-gradient(180deg, rgba(255,255,255,0.78), rgba(255,255,255,0.60))",
                WebkitBackdropFilter: "blur(14px) saturate(160%)",
                backdropFilter: "blur(14px) saturate(160%)",
                border: "1px solid rgba(15,23,42,0.06)",
                borderRadius: 12,
                padding: "10px 12px",
                boxShadow:
                  "0 20px 25px -5px rgba(0,0,0,0.12), 0 8px 10px -6px rgba(0,0,0,0.08)",
                fontFamily: activeFontStack,
              }}
            >
              {/* Suggestions group */}
              {suggestions.length > 0 && (
                <>
                  <div
                    className="suggestion-dock__title"
                    style={{
                      fontSize: 13,
                      fontWeight: 800,
                      color: "#0f172a",
                      marginRight: 6,
                      whiteSpace: "nowrap",
                      letterSpacing: 0.2,
                      textTransform: "uppercase",
                      opacity: 0.8,
                    }}
                  >
                    Suggestions
                  </div>

                  <div
                    className="suggestion-dock__chips"
                    style={{
                      display: "flex",
                      gap: 8,
                      flexWrap: "nowrap",
                      overflowX: "auto",
                      scrollbarWidth: "thin",
                      maxWidth: "calc(100% - 220px)",
                    }}
                  >
                    {suggestions.map((s) => (
                      <button
                        key={s.id}
                        className="suggestion-chip"
                        title={`${s.label}  •  ${(s.confidence * 100).toFixed(0)}%`}
                        type="button"
                        onClick={() => applySuggestion(s)}
                        onMouseEnter={() => setHoveredSuggestion(s)}
                        onMouseLeave={() => setHoveredSuggestion(null)}
                        data-confidence={s.confidence}
                      >
                        <span className="suggestion-chip__pill">
                          {s.kind === "add-node" ? "＋" : s.kind === "link-to" ? "↗︎" : "◈"}
                        </span>
                        <span className="suggestion-chip__text">{s.label}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}

              {/* divider */}
              {suggestions.length > 0 && guidelines.length > 0 && (
                <div style={{ width: 1, alignSelf: "stretch", background: "rgba(15,23,42,0.06)" }} />
              )}

              {/* Guidelines group */}
              {guidelines.length > 0 && (
                <>
                  <div style={{
                    fontSize: 13, fontWeight: 800, color: "#0f172a",
                    marginLeft: 6, marginRight: 6, whiteSpace: "nowrap",
                    textTransform: "uppercase", opacity: 0.8
                  }}>
                    Guidelines
                  </div>

                  <div style={{
                    display: "flex", gap: 8, flexWrap: "nowrap", overflowX: "auto",
                    scrollbarWidth: "thin", maxWidth: "calc(100% - 220px)"
                  }}>
                    {guidelines.map((g, idx) => (
                      <button
                        key={`gl-${idx}-${g.nodeId ?? "new"}`}
                        className="suggestion-chip"
                        title={`${g.text ?? ""} • ${Math.round((g.relevance ?? 0) * 100)}%`}
                        type="button"
                        onClick={() => applyGuideline(g)}
                        style={{ cursor: "pointer" }}
                      >
                        <span className="suggestion-chip__pill">◎</span>
                        <span className="suggestion-chip__text">
                          {(g.text ?? "Next step").length > 80
                            ? (g.text ?? "Next step").slice(0, 79) + "…"
                            : (g.text ?? "Next step")}
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}

              <button
                className="suggestion-dock__close"
                onClick={() => {
                  setFocusedNodeId(null);
                  setSuggestions([]);
                  setHoveredSuggestion(null);
                  setGuidelines([]);
                }}
                title="Hide suggestions"
                style={{
                  marginLeft: "auto",
                  border: "1px solid rgba(0,0,0,0.06)",
                  background:
                    "linear-gradient(180deg, rgba(255,255,255,0.95), rgba(255,255,255,0.8))",
                  WebkitBackdropFilter: "blur(6px)",
                  backdropFilter: "blur(6px)",
                  color: "#475569",
                  borderRadius: 10,
                  padding: "6px 10px",
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                Hide
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- helpers ---------- */

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
      <span
        style={{
          width: 10,
          height: 10,
          borderRadius: 999,
          background: color,
          boxShadow: "0 0 0 2px white, 0 0 0 3px rgba(0,0,0,0.05)",
        }}
      />
      <span>{label}</span>
    </div>
  );
}

function btnStyle(color: string, solid = false): React.CSSProperties {
  return {
    borderRadius: 10,
    padding: "6px 10px",
    border: `1px solid ${color}`,
    background: solid ? color : "#ffffff",
    color: solid ? "#ffffff" : "#1f2937",
    boxShadow: "0 10px 16px rgba(0,0,0,0.06)",
    cursor: "pointer",
  };
}

function segLabelStyle(active: boolean): React.CSSProperties {
  return {
    border: `1px solid ${active ? "#2563eb" : "#e5e7eb"}`,
    background: active ? "#eff6ff" : "#ffffff",
    color: "#1f2937",
    borderRadius: 8,
    padding: "6px 10px",
    cursor: "pointer",
    userSelect: "none",
  };
}

function weightToColor(w: number) {
  const r = Math.round(255 * (1 - w));
  const g = Math.round(200 * w + 30);
  return `rgb(${r},${g},80)`;
}

function cubicPoint(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  t: number
) {
  const q0 = lerpPt(p0, p1, t);
  const q1 = lerpPt(p1, p2, t);
  const q2 = lerpPt(p2, p3, t);
  const r0 = lerpPt(q0, q1, t);
  const r1 = lerpPt(q1, q2, t);
  return lerpPt(r0, r1, t);
}
function lerpPt(a: { x: number; y: number }, b: { x: number; y: number }, t: number) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.x - a.x) * 0 + (b.y - a.y) * t };
}
function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

// ---- smart placement / collision-avoidance ----
const MIN_GAP = 16;
const RING_STEP = 80;
const RING_LIMIT = 8;

function overlaps(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
) {
  return !(
    a.x + a.w + MIN_GAP <= b.x ||
    b.x + b.w + MIN_GAP <= a.x ||
    a.y + a.h + MIN_GAP <= b.y ||
    b.y + b.h + MIN_GAP <= a.y
  );
}

function testPosition(nx: number, ny: number, nodes: FlowNode[]) {
  const rectA = {
    x: clamp(nx, 0, WORLD_W - NODE_W),
    y: clamp(ny, 0, WORLD_H - NODE_H),
    w: NODE_W,
    h: NODE_H,
  };
  for (const n of nodes) {
    const rectB = { x: n.x, y: n.y, w: NODE_W, h: NODE_H };
    if (overlaps(rectA, rectB)) return { ok: false, x: rectA.x, y: rectA.y };
  }
  return { ok: true, x: rectA.x, y: rectA.y };
}

function findFreeSlot(preferredX: number, preferredY: number, nodes: FlowNode[]) {
  let t = testPosition(preferredX, preferredY, nodes);
  if (t.ok) return { nx: t.x, ny: t.y };

  for (let ring = 1; ring <= RING_LIMIT; ring++) {
    const step = RING_STEP * ring;
    const candidates = [
      { x: preferredX + step, y: preferredY },
      { x: preferredX, y: preferredY + step },
      { x: preferredX - step, y: preferredY },
      { x: preferredX, y: preferredY - step },
      { x: preferredX + step, y: preferredY + step },
      { x: preferredX - step, y: preferredY + step },
      { x: preferredX + step, y: preferredY - step },
      { x: preferredX - step, y: preferredY - step },
    ];
    for (const c of candidates) {
      t = testPosition(c.x, c.y, nodes);
      if (t.ok) return { nx: t.x, ny: t.y };
    }
  }

  return {
    nx: clamp(preferredX, 0, WORLD_W - NODE_W),
    ny: clamp(preferredY, 0, WORLD_H - NODE_H),
  };
}

function placeNear(focus: FlowNode, nodesAll: FlowNode[]) {
  const PAD = 20;
  let prefX = focus.x + NODE_W + PAD;
  let prefY = focus.y;

  if (prefX + NODE_W > WORLD_W) {
    prefX = Math.max(PAD, focus.x - NODE_W - PAD);
  }

  return findFreeSlot(prefX, prefY, nodesAll);
}

function mergePatchedNodes(
  current: FlowNode[],
  patches: Array<Partial<FlowNode> & { id: string }>
): FlowNode[] {
  const byId = new Map(patches.map((p) => [p.id, p]));
  return current.map((n) => {
    const p = byId.get(n.id);
    return p ? { ...n, ...p, x: p.x ?? n.x, y: p.y ?? n.y, timestamp: p.timestamp ?? n.timestamp } : n;
  });
}
