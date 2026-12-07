// Ported from pi-coding-agent 1.1.0 (github.com/earendil-works/pi). MIT License, Copyright (c) 2025 Mario Zechner. See THIRD_PARTY_NOTICES.md.
import { applyExifOrientation } from "./exif-orientation.mjs";
import { loadPhoton } from "./photon.mjs";

function encodePng(photon, bytes) {
    try {
        const rawImage = photon.PhotonImage.new_from_byteslice(bytes);
        const image = applyExifOrientation(photon, rawImage, bytes);
        if (image !== rawImage) rawImage.free();
        try {
            return new Uint8Array(image.get_bytes());
        } finally {
            image.free();
        }
    } catch {
        return null;
    }
}

export async function convertImageBytesToPng(bytes) {
    const photon = await loadPhoton();
    if (!photon) return null;
    return encodePng(photon, bytes);
}
