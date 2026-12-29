/**
 * The game's few sounds, made on the spot with Web Audio: a snap when a piece
 * goes on, a chime when a kit is finished, a rumble for the rocket. Nothing
 * plays before the player's first click, and the toggle is remembered.
 */
const KEY = "play.muted"

let context: AudioContext | null = null
let muted = false
try {
    muted = localStorage.getItem(KEY) === "1"
} catch {
    // No storage: sound stays on for this visit.
}

function audio() {
    if (muted) return null
    try {
        context ??= new AudioContext()
        if (context.state === "suspended") void context.resume()
        return context
    } catch {
        return null
    }
}

export const sound = {
    get muted() {
        return muted
    },
    toggle() {
        muted = !muted
        try {
            localStorage.setItem(KEY, muted ? "1" : "0")
        } catch {
            // Not remembered, then.
        }
        return muted
    },
    /** Plastic on plastic. `pitch` varies it a little so a run of them is not one note. */
    snap(pitch = 1) {
        const a = audio()
        if (!a) return
        const now = a.currentTime
        const tone = a.createOscillator()
        const level = a.createGain()
        tone.type = "triangle"
        tone.frequency.setValueAtTime(1100 * pitch, now)
        tone.frequency.exponentialRampToValueAtTime(260 * pitch, now + 0.045)
        level.gain.setValueAtTime(0.16, now)
        level.gain.exponentialRampToValueAtTime(0.001, now + 0.07)
        tone.connect(level).connect(a.destination)
        tone.start(now)
        tone.stop(now + 0.08)
    },
    /** Three rising notes. */
    chime() {
        const a = audio()
        if (!a) return
        ;[523.25, 659.25, 783.99].forEach((note, i) => {
            const at = a.currentTime + i * 0.11
            const tone = a.createOscillator()
            const level = a.createGain()
            tone.type = "sine"
            tone.frequency.value = note
            level.gain.setValueAtTime(0.0001, at)
            level.gain.exponentialRampToValueAtTime(0.14, at + 0.02)
            level.gain.exponentialRampToValueAtTime(0.001, at + 0.5)
            tone.connect(level).connect(a.destination)
            tone.start(at)
            tone.stop(at + 0.55)
        })
    },
    /** Engine noise that swells and fades over `seconds`. */
    rumble(seconds: number) {
        const a = audio()
        if (!a) return
        const length = Math.floor(a.sampleRate * seconds)
        const buffer = a.createBuffer(1, length, a.sampleRate)
        const samples = buffer.getChannelData(0)
        for (let i = 0; i < length; i++) samples[i] = Math.random() * 2 - 1
        const noise = a.createBufferSource()
        noise.buffer = buffer
        const filter = a.createBiquadFilter()
        filter.type = "lowpass"
        filter.frequency.setValueAtTime(220, a.currentTime)
        filter.frequency.linearRampToValueAtTime(900, a.currentTime + seconds * 0.5)
        const level = a.createGain()
        level.gain.setValueAtTime(0.0001, a.currentTime)
        level.gain.exponentialRampToValueAtTime(0.3, a.currentTime + 0.4)
        level.gain.exponentialRampToValueAtTime(0.001, a.currentTime + seconds)
        noise.connect(filter).connect(level).connect(a.destination)
        noise.start()
    },
}
