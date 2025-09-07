import { useState } from "react";

type Props = {
  onAdd: (text: string, type: 'symptom' | 'question' | 'response') => void;
  linkMode: boolean;
  onToggleLinkMode: () => void;
};

export default function CreateNodeMenu({ onAdd, linkMode, onToggleLinkMode }: Props) {
  const [text, setText] = useState("");
  const [type, setType] = useState<'symptom' | 'question' | 'response'>('symptom');

  const handleAddNode = () => {
    if (!text.trim()) return;
    onAdd(text.trim(), type);
    setText("");
  };

  return (
    <div
      style={{
        position: "fixed",
        top: 16,
        left: 16,
        background: "white",
        border: "1px solid #eee",
        borderRadius: 12,
        padding: 12,
        boxShadow: "0 6px 24px rgba(0,0,0,0.08)",
        display: "flex",
        gap: 8,
        alignItems: "center",
        zIndex: 10,
      }}
    >
      <select
        value={type}
        onChange={(e) => setType(e.target.value as any)}
        style={{ border: "1px solid #ddd", borderRadius: 8, padding: "8px 10px" }}
      >
        <option value="symptom">symptom</option>
        <option value="question">question</option>
        <option value="response">response</option>
      </select>

      <input
        placeholder="Node text…"
        value={text}
        onChange={(e) => setText(e.target.value)}
        style={{
          border: "1px solid #ddd",
          borderRadius: 8,
          padding: "8px 10px",
          minWidth: 220,
        }}
      />

      <button
        onClick={handleAddNode}
        style={{
          borderRadius: 8,
          padding: "8px 12px",
          border: "1px solid #ddd",
          background: "#f8f8f8",
          cursor: "pointer",
        }}
      >
        ➕ Add Node
      </button>

      <button
        title="Link nodes"
        onClick={onToggleLinkMode}
        style={{
          borderRadius: 8,
          padding: "8px 12px",
          border: linkMode ? "2px solid #22c55e" : "1px solid #ddd",
          background: linkMode ? "#eafff0" : "#f8f8f8",
          cursor: "pointer",
        }}
      >
        🔗 Link
      </button>
    </div>
  );
}
