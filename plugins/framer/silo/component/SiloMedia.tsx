// Silo Media: shows an image or video stored in Silo.
// Added and kept up to date by the Silo plugin. Changes made here are replaced when the plugin
// updates this file, so change the plugin's copy instead.
// silo-media-version: 5
import { addPropertyControls, ControlType, RenderTarget } from "framer"
import { useEffect, useState, type CSSProperties } from "react"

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
    // Auto: the plugin's saved sizes when they belong to this URL, otherwise sizes built from the
    // URL itself, which is all a CMS field holds.
    const srcset = resolution === "auto" && kind === "image" ? autoSrcset(src, ownSrcset, lossless) : ""
    // The file can be deleted or moved out of Silo after it's placed. Remember which URL failed so
    // picking another file clears the error.
    const [failedSrc, setFailedSrc] = useState("")
    const onCanvas = RenderTarget.current() === RenderTarget.canvas
    // Framer's prerender puts a breakpoint condition in front of every `sizes` it writes, and
    // `auto` only counts as the first entry, so a prerendered lazy image would ignore it and load
    // the largest copy. A lazy image with sizes therefore leaves its picture out of the prerender
    // and adds it once the page is live, with `sizes` set by React: one request, at the drawn
    // width. The server and the first client render are the same, so nothing mismatches.
    const [live, setLive] = useState(false)
    useEffect(() => setLive(true), [])
    const waiting = Boolean(srcset) && loading === "lazy" && !live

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

    const image = (
        <img
            src={waiting ? undefined : imageSrc}
            srcSet={waiting ? undefined : srcset || undefined}
            // "auto" lets the browser use the layer's drawn width, for lazy images only. An eager
            // image is fetched before the page has a layout, so only "100vw" is safe: it can pick
            // a larger copy than needed, never a smaller one, and measuring afterwards would
            // download the picture twice.
            sizes={srcset && !waiting ? (loading === "lazy" ? "auto, 100vw" : "100vw") : undefined}
            alt={alt}
            loading={loading}
            decoding="async"
            draggable={false}
            onError={() => setFailedSrc(src)}
            style={waiting ? { ...box, visibility: "hidden" } : box}
        />
    )
    if (!waiting) return image
    // Without scripts the page never goes live, so give those readers the picture as it was.
    return (
        <>
            {image}
            <noscript>
                <img
                    src={imageSrc}
                    srcSet={srcset}
                    sizes="100vw"
                    alt={alt}
                    loading="lazy"
                    decoding="async"
                    style={box}
                />
            </noscript>
        </>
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

/** The widths Silo resizes to. It answers any other `w` with an error. */
const BUILT_WIDTHS = [512, 1024, 2048]

/** Silo's own `/media/<id>` route; the id is a ULID. A path prefix in front of it is allowed. */
const SILO_ROUTE = /\/media\/[0-9A-Za-z]{26}$/

/** Object stores answer a file as it is, whatever `w` says, so they get no sizes. */
const OBJECT_STORE_HOST = /(^|\.)(amazonaws\.com|r2\.cloudflarestorage\.com|storage\.googleapis\.com|digitaloceanspaces\.com|backblazeb2\.com)$/

function isSiloRoute(url: string): boolean {
    try {
        const { pathname, hostname, search, hash } = new URL(url)
        return SILO_ROUTE.test(pathname) && !OBJECT_STORE_HOST.test(hostname) && !hash && !/[?&]w=/.test(search)
    } catch {
        return false
    }
}

/**
 * The `srcset` for "auto". The sizes the plugin saved win when they belong to this URL. Without
 * them, a Silo image URL gets 512, 1024 and 2048 wide copies built from it. The width of the
 * original is unknown here, so each label is the width asked for: Silo never enlarges, so a
 * smaller original answers each candidate as itself, and the browser, which only picks the
 * smallest label that covers what it needs, never fetches more than the original. Any other URL
 * gets none and loads as before.
 */
function autoSrcset(src: string, saved: string, lossless: boolean): string {
    if (saved) {
        return lossless
            ? saved
                  .split(",")
                  .map((candidate) => {
                      const [url, label] = candidate.trim().split(/\s+/)
                      return `${url}&lossless=true ${label}`
                  })
                  .join(", ")
            : saved
    }
    if (!isSiloRoute(src)) return ""
    return BUILT_WIDTHS.map((width) => `${withQuery(src, String(width), lossless)} ${width}w`).join(", ")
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
