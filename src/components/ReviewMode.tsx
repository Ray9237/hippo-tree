import React from 'react';
import type { FlowNode, FlowConnection } from '../types';
import './ReviewMode.css';

interface ReviewModeProps {
  nodes: FlowNode[];
  connections: FlowConnection[];
  conversationHistory: Array<{role: string, content: string}>;
}

const ReviewMode: React.FC<ReviewModeProps> = ({ nodes, connections, conversationHistory }) => {
  const calculateSessionScore = (): number => {
    if (connections.length === 0) return 0;
    const avgWeight = connections.reduce((sum, conn) => sum + conn.weight, 0) / connections.length;
    return Math.round(avgWeight * 100);
  };

  const getQuestionQuality = (index: number): 'excellent' | 'good' | 'poor' => {
    const relevantConnection = connections[index];
    if (!relevantConnection) return 'poor';
    
    if (relevantConnection.weight > 0.7) return 'excellent';
    if (relevantConnection.weight > 0.4) return 'good';
    return 'poor';
  };

  const getRecommendations = (): string[] => {
    const score = calculateSessionScore();
    const recommendations = [];

    if (score < 30) {
      recommendations.push("Focus on asking more targeted questions about specific symptoms");
      recommendations.push("Try to establish a logical flow from general to specific symptoms");
    } else if (score < 70) {
      recommendations.push("Good progress! Try to make stronger connections between related symptoms");
      recommendations.push("Consider asking follow-up questions to clarify symptom severity");
    } else {
      recommendations.push("Excellent questioning strategy!");
      recommendations.push("You demonstrated strong logical flow in your diagnosis approach");
    }

    return recommendations;
  };

  return (
    <div className="review-mode">
      <div className="review-content">
        <div className="review-summary">
          <h2>Session Review</h2>
          <div className="score-display">
            <div className="score-circle">
              <span className="score-number">{calculateSessionScore()}</span>
              <span className="score-label">Score</span>
            </div>
            <div className="session-stats">
              <div className="stat">
                <span className="stat-number">{nodes.length}</span>
                <span className="stat-label">Total Nodes</span>
              </div>
              <div className="stat">
                <span className="stat-number">{connections.length}</span>
                <span className="stat-label">Connections</span>
              </div>
              <div className="stat">
                <span className="stat-number">{conversationHistory.filter(m => m.role === 'user').length}</span>
                <span className="stat-label">Questions Asked</span>
              </div>
            </div>
          </div>
        </div>

        <div className="review-sections">
          <div className="conversation-review">
            <h3>Question Analysis</h3>
            <div className="question-list">
              {conversationHistory
                .filter(message => message.role === 'user')
                .map((message, index) => {
                  const quality = getQuestionQuality(index);
                  return (
                    <div key={index} className={`question-item ${quality}`}>
                      <div className="question-text">{message.content}</div>
                      <div className="question-quality">
                        <span className={`quality-badge ${quality}`}>
                          {quality.toUpperCase()}
                        </span>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          <div className="recommendations">
            <h3>Recommendations</h3>
            <ul className="recommendation-list">
              {getRecommendations().map((rec, index) => (
                <li key={index} className="recommendation-item">{rec}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flowchart-review">
          <h3>Complete Flow Visualization</h3>
          <svg className="review-flowchart" viewBox="0 0 800 600">
            {connections.map(connection => {
              const fromNode = nodes.find(n => n.id === connection.from);
              const toNode = nodes.find(n => n.id === connection.to);
              
              if (!fromNode || !toNode) return null;

              const red = Math.round(255 * (1 - connection.weight));
              const green = Math.round(255 * connection.weight);

              return (
                <line
                  key={connection.id}
                  x1={fromNode.x * 2 + 60}
                  y1={fromNode.y + 20}
                  x2={toNode.x * 2 + 60}
                  y2={toNode.y + 20}
                  stroke={`rgb(${red}, ${green}, 0)`}
                  strokeWidth={2 + connection.weight * 4}
                  markerEnd="url(#reviewArrow)"
                />
              );
            })}

            <defs>
              <marker
                id="reviewArrow"
                markerWidth="10"
                markerHeight="7"
                refX="9"
                refY="3.5"
                orient="auto"
              >
                <polygon points="0 0, 10 3.5, 0 7" fill="#666" />
              </marker>
            </defs>

            {nodes.map(node => {
              const nodeColor = {
                'symptom': '#FF6B6B',
                'question': '#4ECDC4',
                'response': '#45B7D1'
              }[node.type] || '#95A5A6';

              return (
                <g key={node.id}>
                  <rect
                    x={node.x * 2}
                    y={node.y}
                    width="120"
                    height="40"
                    rx="8"
                    fill={nodeColor}
                    stroke="#fff"
                    strokeWidth="2"
                  />
                  <text
                    x={node.x * 2 + 60}
                    y={node.y + 25}
                    textAnchor="middle"
                    fill="white"
                    fontSize="11"
                    fontWeight="500"
                  >
                    {node.text.length > 12 ? node.text.substring(0, 12) + '...' : node.text}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
};

export default ReviewMode;