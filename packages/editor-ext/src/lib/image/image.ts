import Image from "@tiptap/extension-image";
import { ImageOptions as DefaultImageOptions } from "@tiptap/extension-image";
import { ReactNodeViewRenderer } from "@tiptap/react";
import {
  mergeAttributes,
  Range,
} from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";


export interface ImageOptions extends DefaultImageOptions {
  view: any;
}

export interface ImageAttributes {
  src?: string;
  alt?: string;
  align?: string;
  showCaption?: boolean;
  caption?: string;
  attachmentId?: string;
  size?: number;
  width?: number | string;
  height?: number;
  aspectRatio?: number;
  placeholder?: {
    id: string;
    name: string;
  };
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    imageBlock: {
      setImage: (attributes: ImageAttributes) => ReturnType;
      setImageAt: (
        attributes: ImageAttributes & { pos: number | Range },
      ) => ReturnType;
      setImageAlign: (align: "left" | "center" | "right" | "floatLeft" | "floatRight") => ReturnType;
      setImageWidth: (width: number) => ReturnType;
      setImageSize: (width: number, height: number) => ReturnType;
      toggleImageCaption: () => ReturnType;
    };
  }
}

export const TiptapImage = Image.extend<ImageOptions>({
  name: "image",

  inline: false,
  group: "block",
  isolating: true,
  atom: true,
  defining: true,

  addOptions() {
    return {
      ...this.parent?.(),
      view: null,
    };
  },

  addAttributes() {
    return {
      src: {
        default: "",
        parseHTML: (element) => getImageFromElement(element)?.getAttribute("src"),
        renderHTML: (attributes) => ({
          src: attributes.src,
        }),
      },
      width: {
        default: null,
        parseHTML: (element) => {
          const raw = getImageFromElement(element)?.getAttribute("width");
          if (!raw) return null;
          if (raw.endsWith("%")) return raw;
          const num = parseFloat(raw);
          return isNaN(num) ? null : num;
        },
        renderHTML: (attributes: ImageAttributes) => ({
          width: attributes.width,
        }),
      },
      height: {
        default: null,
        parseHTML: (element) => {
          const raw = getImageFromElement(element)?.getAttribute("height");
          if (!raw) return null;
          const num = parseFloat(raw);
          return isNaN(num) ? null : num;
        },
        renderHTML: (attributes: ImageAttributes) => ({
          height: attributes.height,
        }),
      },
      align: {
        default: "center",
        parseHTML: (element) => {
          if (element.tagName === "FIGURE") {
            return element.getAttribute("data-align");
          }
          return getImageFromElement(element)?.getAttribute("data-align");
        },
        renderHTML: (attributes: ImageAttributes) => ({
          "data-align": attributes.align,
        }),
      },
      alt: {
        default: undefined,
        parseHTML: (element) => getImageFromElement(element)?.getAttribute("alt"),
        renderHTML: (attributes: ImageAttributes) => ({
          alt: attributes.alt,
        }),
      },
      showCaption: {
        default: false,
        parseHTML: (element) =>
          element.tagName === "FIGURE" ||
          element.getAttribute("data-show-caption") === "true",
        renderHTML: (attributes: ImageAttributes) =>
          attributes.showCaption ? { "data-show-caption": "true" } : {},
      },
      caption: {
        default: "",
        parseHTML: (element) => {
          const fig = element.closest("figure");
          const figcaption = fig?.querySelector("figcaption");
          return figcaption?.textContent || "";
        },
        renderHTML: (attributes: ImageAttributes) => ({
          "data-caption": attributes.caption || "",
        }),
      },
      attachmentId: {
        default: undefined,
        parseHTML: (element) =>
          getImageFromElement(element)?.getAttribute("data-attachment-id"),
        renderHTML: (attributes: ImageAttributes) => ({
          "data-attachment-id": attributes.attachmentId,
        }),
      },
      size: {
        default: null,
        parseHTML: (element) =>
          getImageFromElement(element)?.getAttribute("data-size"),
        renderHTML: (attributes: ImageAttributes) => ({
          "data-size": attributes.size,
        }),
      },
      aspectRatio: {
        default: null,
        parseHTML: (element) =>
          getImageFromElement(element)?.getAttribute("data-aspect-ratio"),
        renderHTML: (attributes: ImageAttributes) => ({
          "data-aspect-ratio": attributes.aspectRatio,
        }),
      },
      placeholder: {
        default: null,
        rendered: false,
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "figure",
        getAttrs: (node) => {
          const img = node.querySelector("img");
          if (!img) return false;

          return {
            src: img.getAttribute("src"),
            alt: img.getAttribute("alt"),
            width: img.getAttribute("width"),
            height: img.getAttribute("height"),
            align: node.getAttribute("data-align") || img.getAttribute("data-align"),
            attachmentId: img.getAttribute("data-attachment-id"),
            size: img.getAttribute("data-size"),
            aspectRatio: img.getAttribute("data-aspect-ratio"),
            showCaption: true,
            caption: node.querySelector("figcaption")?.textContent || "",
          };
        },
      },
      {
        tag: "img[src]",
        getAttrs: (node) => {
          if (node.closest("figure")) return false;
          return null;
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes, node }) {
    const mergedAttributes = mergeAttributes(
      this.options.HTMLAttributes,
      HTMLAttributes,
    );

    const showCaption = node.attrs.showCaption === true;
    const caption = node.attrs.caption || "";
    const align = node.attrs.align;

    const imgAttrs = { ...mergedAttributes };
    delete imgAttrs["data-show-caption"];
    delete imgAttrs["data-caption"];
    if (showCaption) {
      delete imgAttrs["data-align"];
    }

    if (showCaption) {
      const figureAttrs: Record<string, string> = { "data-show-caption": "true" };
      if (align) {
        figureAttrs["data-align"] = String(align);
      }

      return [
        "figure",
        figureAttrs,
        ["img", imgAttrs],
        ["figcaption", {}, caption],
      ];
    }

    return ["img", imgAttrs];
  },

  addCommands() {
    return {
      setImage:
        (attrs: ImageAttributes) =>
        ({ commands }) => {
          return commands.insertContent({
            type: "image",
            attrs: attrs,
          });
        },

      setImageAt:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContentAt(attrs.pos, {
            type: "image",
            attrs: attrs,
          });
        },

      setImageAlign:
        (align) =>
        ({ commands }) =>
          commands.updateAttributes("image", { align }),

      setImageWidth:
        (width) =>
        ({ commands }) =>
          commands.updateAttributes("image", { width }),

      setImageSize:
        (width, height) =>
        ({ commands }) =>
          commands.updateAttributes("image", { width, height }),

      toggleImageCaption:
        () =>
        ({ state, commands }) => {
          if (!(state.selection instanceof NodeSelection)) {
            return false;
          }

          const { node } = state.selection;
          if (node.type.name !== this.name) {
            return false;
          }

          return commands.updateAttributes("image", {
            showCaption: !node.attrs.showCaption,
          });
        },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(this.options.view);
  },
});


function getImageFromElement(element: Element): Element | null {
  if (element.tagName === "FIGURE") {
    return element.querySelector("img");
  }

  if (element.tagName === "IMG") {
    return element;
  }

  return element.querySelector("img");
}
