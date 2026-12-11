// Silo Media: shows an image or video stored in Silo.
// Added and kept up to date by the Silo plugin. Changes made here are replaced when the plugin
// updates this file, so change the plugin's copy instead.
// silo-media-version: 3
import { addPropertyControls, ControlType, RenderTarget } from "framer"
import { useState, type CSSProperties } from "react"

type Kind = "image" | "video"
type Fit = "cover" | "contain" | "fill"
/** "auto" lets the browser pick from Silo's copies; a number is a fixed Silo width. */
type Resolution = "auto" | "512" | "1024" | "2048" | "full"

interface Props {
    siloSrc: string
    kind: Kind
    alt: string
    fit: Fit
    loading: "lazy" | "eager"
    autoPlay: boolean
    loop: boolean
    muted: boolean
    controls: boolean
    poster: string
    resolution: Resolution
    lossless: boolean
    /** Silo's smaller copies of the image, set by the plugin when it places or swaps a file. */
    siloSrcset: string
    /** The Silo URL `siloSrcset` was made for. */
    siloSrcsetFor: string
    style?: CSSProperties
}

/**
 * @framerSupportedLayoutWidth any-prefer-fixed
 * @framerSupportedLayoutHeight any-prefer-fixed
 * @framerIntrinsicWidth 400
 * @framerIntrinsicHeight 300
 * @framerDisableUnlink
 */
export default function SiloMedia(props: Props) {
    const { siloSrc, kind, alt, fit, loading, autoPlay, loop, muted, controls, poster, style } = props
    const src = (siloSrc || "").trim()
    // Only when the sizes belong to this URL: a hand-edited URL or a CMS field keeps the sizes of
    // the file first placed, which would show the wrong picture.
    const ownSrcset = props.siloSrcsetFor && props.siloSrcsetFor.trim() === src ? props.siloSrcset : ""
    const { resolution, lossless } = props
    // A fixed width works for any Silo URL, CMS fields included: Silo sends a file it can't
    // resize as uploaded. "auto" needs the sizes the plugin saved.
    const imageSrc =
        src && resolution !== "auto" && resolution !== "full"
            ? withQuery(src, resolution, lossless)
            : src
    const srcset =
        resolution === "auto" && ownSrcset && lossless
            ? ownSrcset
                  .split(",")
                  .map((candidate) => {
                      const [url, label] = candidate.trim().split(/\s+/)
                      return `${url}&lossless=true ${label}`
                  })
                  .join(", ")
            : resolution === "auto"
              ? ownSrcset
              : ""
    // The file can be deleted or moved out of Silo after it's placed. Remember which URL failed so
    // picking another file clears the error.
    const [failedSrc, setFailedSrc] = useState("")
    const onCanvas = RenderTarget.current() === RenderTarget.canvas

    const box: CSSProperties = {
        width: "100%",
        height: "100%",
        display: "block",
        objectFit: fit,
        ...style,
    }

    if (!src) {
        if (!onCanvas) return null
        return <div style={{ ...box, ...placeholder }}>Pick a file in the Silo plugin</div>
    }

    if (failedSrc === src) {
        // On the site, keep the space empty rather than show a broken image.
        if (!onCanvas) return <div style={box} aria-hidden="true" />
        return (
            <div style={{ ...box, ...placeholder }}>
                File not found in Silo. Pick another in the Silo plugin.
            </div>
        )
    }

    if (kind === "video") {
        return (
            <video
                key={src}
                src={src}
                poster={poster || undefined}
                autoPlay={autoPlay}
                loop={loop}
                // Browsers only autoplay muted video.
                muted={muted || autoPlay}
                controls={controls}
                playsInline
                preload="metadata"
                onError={() => setFailedSrc(src)}
                style={box}
            />
        )
    }

    return (
        <img
            src={imageSrc}
            srcSet={srcset || undefined}
            // "auto" lets the browser use the layer's drawn width, for lazy images only.
            sizes={srcset ? (loading === "lazy" ? "auto, 100vw" : "100vw") : undefined}
            alt={alt}
            loading={loading}
            decoding="async"
            draggable={false}
            onError={() => setFailedSrc(src)}
            style={box}
        />
    )
}

SiloMedia.defaultProps = {
    siloSrc: "",
    kind: "image",
    alt: "",
    fit: "cover",
    loading: "lazy",
    autoPlay: true,
    loop: true,
    muted: true,
    controls: false,
    poster: "",
    resolution: "auto",
    lossless: false,
    siloSrcset: "",
    siloSrcsetFor: "",
}

/** Adds Silo's resize options to a media URL, keeping any query it already has. */
function withQuery(url: string, width: string, lossless: boolean): string {
    const query = `w=${width}${lossless ? "&lossless=true" : ""}`
    return `${url}${url.includes("?") ? "&" : "?"}${query}`
}

const placeholder: CSSProperties = {
    alignItems: "center",
    justifyContent: "center",
    display: "flex",
    padding: 12,
    textAlign: "center",
    fontSize: 12,
    color: "#888",
    background: "rgba(136, 136, 136, 0.1)",
    border: "1px dashed rgba(136, 136, 136, 0.5)",
    boxSizing: "border-box",
}

addPropertyControls(SiloMedia, {
    siloSrc: {
        type: ControlType.String,
        title: "Silo URL",
        placeholder: "https://…/media/…",
        description: "Pick a file in the Silo plugin, or connect a CMS field.",
    },
    kind: {
        type: ControlType.Enum,
        title: "Type",
        options: ["image", "video"],
        optionTitles: ["Image", "Video"],
        displaySegmentedControl: true,
    },
    alt: {
        type: ControlType.String,
        title: "Alt Text",
        placeholder: "Describe the image",
        hidden: (props: Props) => props.kind === "video",
    },
    fit: {
        type: ControlType.Enum,
        title: "Fit",
        options: ["cover", "contain", "fill"],
        optionTitles: ["Fill", "Fit", "Stretch"],
    },
    resolution: {
        type: ControlType.Enum,
        title: "Resolution",
        options: ["auto", "512", "1024", "2048", "full"],
        optionTitles: ["Auto", "Small", "Medium", "Large", "Full"],
        description: "Auto picks a size for each screen. Full is the original file.",
        hidden: (props: Props) => props.kind === "video",
    },
    lossless: {
        type: ControlType.Boolean,
        title: "Lossless",
        description: "Has no effect when Resolution is Full.",
        hidden: (props: Props) => props.kind === "video",
    },
    loading: {
        type: ControlType.Enum,
        title: "Loading",
        options: ["lazy", "eager"],
        optionTitles: ["Lazy", "Eager"],
        displaySegmentedControl: true,
        hidden: (props: Props) => props.kind === "video",
    },
    autoPlay: {
        type: ControlType.Boolean,
        title: "Autoplay",
        hidden: (props: Props) => props.kind !== "video",
    },
    loop: {
        type: ControlType.Boolean,
        title: "Loop",
        hidden: (props: Props) => props.kind !== "video",
    },
    muted: {
        type: ControlType.Boolean,
        title: "Muted",
        hidden: (props: Props) => props.kind !== "video" || props.autoPlay,
    },
    controls: {
        type: ControlType.Boolean,
        title: "Controls",
        hidden: (props: Props) => props.kind !== "video",
    },
    poster: {
        type: ControlType.String,
        title: "Poster URL",
        placeholder: "Optional image URL",
        hidden: (props: Props) => props.kind !== "video",
    },
    // Set by the plugin, never by hand.
    siloSrcset: { type: ControlType.String, title: "Sizes", hidden: () => true },
    siloSrcsetFor: { type: ControlType.String, title: "Sizes For", hidden: () => true },
})
