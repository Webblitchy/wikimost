import { NodeViewProps, NodeViewWrapper } from "@tiptap/react";
import { Group, Loader, Text } from "@mantine/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { getFileUrl } from "@/lib/config.ts";
import clsx from "clsx";
import classes from "./video-view.module.css";
import { useTranslation } from "react-i18next";
import { ResizableMedia } from "../common/resizable-media";

export default function VideoView(props: NodeViewProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useTranslation();
  const { editor, node, selected } = props;
  const { src, width, align, aspectRatio, placeholder } = node.attrs;

  const [liveWidth, setLiveWidth] = useState<number | null>(null);

  const isFloat = align === "floatLeft" || align === "floatRight";
  const effectiveWidth = liveWidth ?? width;

  const cssWidth =
    typeof effectiveWidth === "number"
      ? `${effectiveWidth}px`
      : effectiveWidth ?? undefined;

  const alignClass = useMemo(() => {
    if (align === "left") return "alignLeft";
    if (align === "right") return "alignRight";
    if (align === "center") return "alignCenter";
    return "alignCenter";
  }, [align]);

  const previewSrc = useMemo(() => {
    editor.storage.shared.videoPreviews =
      editor.storage.shared.videoPreviews || {};

    if (placeholder?.id) {
      return editor.storage.shared.videoPreviews[placeholder.id];
    }

    return null;
  }, [placeholder, editor]);

  useEffect(() => {
    const wrapper = ref.current?.closest(".react-renderer.node-video");
    if (wrapper instanceof HTMLElement) {
      wrapper.removeAttribute("style");

      if (isFloat) {
        Object.assign(wrapper.style, {
          float: align === "floatLeft" ? "left" : "right",
          width: cssWidth ?? "",
          padding: align === "floatLeft" ? "0 10px 0 0" : "0 0 0 10px",
        });
      }
    }
  }, [align, isFloat, cssWidth]);

  return (
    <NodeViewWrapper data-drag-handle ref={ref}>
      <ResizableMedia
        className={clsx(
          selected && "ProseMirror-selectednode",
          classes.videoWrapper,
          !src && placeholder && classes.skeleton,
          alignClass,
        )}
        style={{
          aspectRatio: aspectRatio ? aspectRatio : src ? undefined : "16 / 9",
        }}
        width={isFloat ? "100%" : width}
        editable={editor.isEditable && !!src}
        onLiveWidthChange={setLiveWidth}
        onCommit={(w) => props.updateAttributes({ width: w, height: null })}
      >
        {src && (
          <video
            className={classes.video}
            preload="metadata"
            controls
            src={getFileUrl(src)}
          />
        )}
        {!src && previewSrc && (
          <Group pos="relative" h="100%" w="100%">
            <video
              className={classes.video}
              preload="metadata"
              controls
              src={previewSrc}
            />
            <Loader size={20} pos="absolute" top={6} right={6} />
          </Group>
        )}
        {!src && !previewSrc && placeholder && (
          <Group justify="center" wrap="nowrap" gap="xs" maw="100%" px="md">
            <Loader size={20} style={{ flexShrink: 0 }} />
            <Text component="span" size="sm" truncate="end">
              {placeholder?.name
                ? t("Uploading {{name}}", { name: placeholder.name })
                : t("Uploading file")}
            </Text>
          </Group>
        )}
        {!src && !previewSrc && !placeholder && (
          <video className={classes.video} controls />
        )}
      </ResizableMedia>
    </NodeViewWrapper>
  );
}

