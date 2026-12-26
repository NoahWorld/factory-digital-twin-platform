import { isOpenPath } from "../../../../shared/diagram-paths";
import { memo, useMemo } from "react";
import { isPathShape } from "../../../../shared/canvas-primitives";
import { shapePath } from "../../../../shared/shape-geometry";
import { componentLabels, isShapeNodeType, parseShapeProps, type CanvasNode } from "./types";

export const ShapeNode = memo(function ShapeNode({ node }: { node: CanvasNode }) {
  const parsed = useMemo(() => parseShapeProps(node.props, node.type), [node.props, node.type]);

  if (!isShapeNodeType(node.type)) {
    return <div className="chart-config-error" role="alert"><strong>组件类型错误</strong><span>{node.type} 不是图形组件</span></div>;
  }

  if (!parsed.ok) {
    return <div className="chart-config-error" role="alert"><strong>{componentLabels[node.type]}配置错误</strong><span>{parsed.message}</span></div>;
  }

  const { fillColor, borderColor, borderWidth, borderRadius, opacity } = parsed.value;
  if (isPathShape(node.type)) {
    const { direction, ratio, outlineOnly } = parsed.value;
    return (
      <svg
        aria-label={componentLabels[node.type]}
        className={`shape-node-content is-${node.type}`}
        role="img"
        viewBox={`0 0 ${node.width} ${node.height}`}
        preserveAspectRatio="none"
        style={{ display: "block", border: "none", opacity }}
      >
        <path
          d={shapePath(node.type, node.width, node.height, borderWidth, direction, ratio)}
          fillRule="evenodd" strokeLinecap="round"
          fill={outlineOnly || isOpenPath(node.type) ? "none" : fillColor}
          stroke={borderColor}
          strokeWidth={borderWidth}
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <div
      aria-label={componentLabels[node.type]}
      className={`shape-node-content is-${node.type}`}
      role="img"
      style={{
        backgroundColor: fillColor,
        borderColor,
        borderRadius: node.type === "circle" ? "50%" : borderRadius,
        borderWidth,
        opacity,
      }}
    />
  );
});
