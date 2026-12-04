import { NodeViewProps, NodeViewWrapper } from "@tiptap/react";
import { Group, Image, Loader, Text } from "@mantine/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { getFileUrl } from "@/lib/config.ts";
import clsx from "clsx";
import classes from "./image-view.module.css";
import { useTranslation } from "react-i18next";
import { ResizableMedia } from "../common/resizable-media";

export default function ImageView(props: NodeViewProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useTranslation();
  const { editor, node, selected } = props;
  const { src, width, align, title, aspectRatio, placeholder, showCaption, caption } = node.attrs;

  const [liveWidth, setLiveWidth] = useState<number | null>(null);

  const isFloat = align === "floatLeft" || align === "floatRight";
  const effectiveWidth = liveWidth ?? width;

  const cssWidth = typeof effectiveWidth === "number" ? `${effectiveWidth}px` : effectiveWidth ?? undefined;

  const alignClass = useMemo(() => {
    if (align === "left") return "alignLeft";
    if (align === "right") return "alignRight";
    if (align === "center") return "alignCenter";
    return "alignCenter";
  }, [align]);

  const previewSrc = useMemo(() => {
    editor.storage.shared.imagePreviews =
      editor.storage.shared.imagePreviews || {};

    if (placeholder?.id) {
      return editor.storage.shared.imagePreviews[placeholder.id];
    }

    return null;
  }, [placeholder, editor]);

  useEffect(() => {
    const wrapper = ref.current?.closest(".react-renderer.node-image");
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
      <div className={classes.figureWrapper}>
        <ResizableMedia
          className={clsx(
            selected && "ProseMirror-selectednode",
            classes.imageWrapper,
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
            <Image radius="md" fit="contain" src={getFileUrl(src)} alt={title} />
          )}
          {!src && previewSrc && (
            <Group pos="relative" h="100%" w="100%">
              <Image
                radius="md"
                fit="contain"
                src={previewSrc}
                alt={placeholder?.name}
              />
              <Loader size={20} pos="absolute" bottom={6} right={6} />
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
        </ResizableMedia>

        {showCaption && (
          <div
            className={classes.captionContainer}
            style={{
              justifyContent:
                align === "left" || align === "floatLeft"
                  ? "flex-start"
                  : align === "right" || align === "floatRight"
                    ? "flex-end"
                    : "center",
            }}
          >
            <input
              className={classes.captionInput}
              type="text"
              value={caption || ""}
              placeholder={t("Add a caption...")}
              onChange={(event) => {
                props.updateAttributes({ caption: event.currentTarget.value });
              }}
            />
          </div>
        )}
      </div>
    </NodeViewWrapper>
  );
}

