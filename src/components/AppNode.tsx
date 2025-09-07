import { memo } from "react";
import { Handle, Position } from "reactflow"; // values
import type { NodeProps } from "reactflow";    // type-only

type Data = { id: string; text: string; type: 'symptom' | 'question' | 'response' };

const typeColor: Record<Data["type"], string> = {
  symptom: "#e6f7ff",
  question: "#fffbe6",
  response: "#f6ffed",
};

function AppNode({ data }: NodeProps<Data>) {
  // (if you were reading linkMode from a store, keep that here;
  //  this minimal node is display-only)
  return (
    <div
      style={{
        padding: 10,
        borderRadius: 12,
        border: "1px solid #ddd",
        background: typeColor[data.type],
        minWidth: 140,
        boxShadow: "0 6px 18px rgba(0,0,0,0.06)",
      }}
    >
      <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 4, textTransform: "uppercase" }}>
        {data.type}
      </div>
      <div style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.3, whiteSpace: "pre-wrap" }}>
        {data.text}
      </div>

      <Handle type="target" position={Position.Left} />
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

export default memo(AppNode);
