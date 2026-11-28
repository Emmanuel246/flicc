"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeSerial } from "./serial";
export function nfcSupport() {
    if (typeof window === "undefined")
        return { supported: false, reason: "Not in a browser." };
    if (!window.isSecureContext)
        return { supported: false, reason: "Web NFC needs HTTPS." };
    if (!window.NDEFReader)
        return { supported: false, reason: "Web NFC needs Chrome on Android." };
    return { supported: true };
}

function serialFromRecord(record) {
    if (!record) return null;
    try {
        const bytes = record.data ? new Uint8Array(record.data.buffer, record.data.byteOffset, record.data.byteLength) : new Uint8Array();
        const text = record.recordType === "text"
            ? new TextDecoder().decode(bytes.subarray(1 + (bytes[0] & 0x3f)))
            : new TextDecoder().decode(bytes);
        if (record.recordType === "mime" && record.mediaType === "application/vnd.flicc.card+json") {
            const payload = JSON.parse(text);
            return normalizeSerial(payload.serial || "");
        }
        if (record.recordType === "text") {
            const match = text.match(/(?:flicc\s+card\s+)?([0-9a-f]{14})/i);
            if (match) return normalizeSerial(match[1]);
        }
    } catch { }
    return null;
}

export async function writeCardToNfcTag({ serial, name }) {
    const support = nfcSupport();
    if (!support.supported) throw new Error(support.reason || "NFC writing is unavailable.");
    const reader = new window.NDEFReader();
    await reader.write({ records: [
        {
            recordType: "mime",
            mediaType: "application/vnd.flicc.card+json",
            data: new TextEncoder().encode(JSON.stringify({ application: "Flicc", version: 1, serial, ...(name ? { name } : {}) }))
        },
        { recordType: "text", data: `Flicc card ${serial}` }
    ] });
}
/**
 * Scan one card. The raw serialNumber is normalized to 14 lowercase hex chars
 * (A4); anything else is rejected and scanning continues.
 */
export function useNfcScan(onSerial) {
    const [state, setState] = useState({ kind: "idle" });
    const abortRef = useRef(null);
    const cbRef = useRef(onSerial);
    cbRef.current = onSerial;
    const stop = useCallback(() => {
        abortRef.current?.abort();
        abortRef.current = null;
        setState((s) => (s.kind === "scanning" ? { kind: "idle" } : s));
    }, []);
    const start = useCallback(async () => {
        const support = nfcSupport();
        if (!support.supported) {
            setState({ kind: "unsupported", reason: support.reason ?? "Unsupported" });
            return;
        }
        abortRef.current?.abort();
        const ctrl = new AbortController();
        abortRef.current = ctrl;
        try {
            const reader = new window.NDEFReader();
            reader.onreading = (ev) => {
                const serial = ev.message?.records?.map(serialFromRecord).find(Boolean) || normalizeSerial(ev.serialNumber ?? "");
                if (!serial) {
                    setState({
                        kind: "error",
                        message: `Card serial "${ev.serialNumber || "empty"}" is not a 7-byte ID. Use a supported NFC card.`,
                    });
                    return;
                }
                ctrl.abort();
                setState({ kind: "idle" });
                cbRef.current(serial);
            };
            reader.onreadingerror = () => setState({ kind: "error", message: "Could not read that card. Hold it still against the phone and try again." });
            await reader.scan({ signal: ctrl.signal });
            setState({ kind: "scanning" });
        }
        catch (err) {
            const e = err;
            const message = e?.name === "NotAllowedError"
                ? "NFC permission was denied. Allow NFC for this site in Chrome settings."
                : e?.name === "NotSupportedError"
                    ? "NFC is turned off or unavailable on this device."
                    : e?.message || "Could not start NFC scanning.";
            setState({ kind: "error", message });
        }
    }, []);
    useEffect(() => () => abortRef.current?.abort(), []);
    return { state, start, stop };
}
