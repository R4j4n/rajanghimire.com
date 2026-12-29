/**
 * Loads the brick simulation — written in Blood, compiled to WebAssembly from
 * bricks/sim/sim.blood — and exposes its buffers as typed arrays.
 *
 * The module keeps no state of its own: this side allocates the buffers once
 * and passes them in on every call.
 */

const STATE = 16
const TARGET = 12
const MATRIX = 16
const PARAMS = 16

type Exports = {
    memory: WebAssembly.Memory
    __wasm_call_ctors?: () => void
    blood_alloc: (bytes: number, align: number) => number
    sim_layout: () => number
    sim_step: (
        state: number,
        stateLen: number,
        target: number,
        targetLen: number,
        out: number,
        outLen: number,
        params: number,
        paramsLen: number
    ) => number
    sim_blast: (state: number, stateLen: number, ray: number, rayLen: number, reach: number, power: number) => number
}

export type Sim = {
    count: number
    /** Per brick: position 0..3, velocity 3..6, orientation 6..10, spin 10..13, tumble time 13, scale 14, seed 15. */
    state: () => Float32Array
    /** Per brick: position 0..3, orientation 3..7, delay 7, scale 8, half height 9. */
    target: () => Float32Array
    /** Per brick: a column-major 4x4 matrix. */
    matrices: () => Float32Array
    /** dt, time, stiffness, damping, ray origin (3), ray direction (3), reach, strength, gravity, floor. */
    params: () => Float32Array
    step: () => void
    /** Knocks loose the bricks near a ray; returns how many. */
    blast: (origin: ArrayLike<number>, direction: ArrayLike<number>, reach: number, power: number) => number
}

export const STRIDE = { state: STATE, target: TARGET, matrix: MATRIX } as const

export async function loadSim(url: string, count: number): Promise<Sim> {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`sim: ${url} answered ${response.status}`)
    const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {})
    const wasm = instance.exports as unknown as Exports
    wasm.__wasm_call_ctors?.()

    // Both sides must agree on the buffer shapes; the module reports its own.
    const layout = wasm.sim_layout() >>> 0
    const expected = STATE | (TARGET << 8) | (MATRIX << 16) | (PARAMS << 24)
    if (layout !== expected) throw new Error("sim: sim.wasm does not match this build of the page")

    const alloc = (floats: number) => {
        const ptr = wasm.blood_alloc(floats * 4, 16) >>> 0
        if (ptr === 0) throw new Error("sim: out of memory")
        return ptr
    }
    const lengths = { state: count * STATE, target: count * TARGET, out: count * MATRIX, params: PARAMS, ray: 6 }
    const ptrs = {
        state: alloc(lengths.state),
        target: alloc(lengths.target),
        out: alloc(lengths.out),
        params: alloc(lengths.params),
        ray: alloc(lengths.ray),
    }

    // A view dies if the memory ever grows, so views are rebuilt when the
    // underlying buffer changes rather than held forever.
    let buffer: ArrayBufferLike | null = null
    let views!: Record<keyof typeof ptrs, Float32Array>
    const view = (name: keyof typeof ptrs) => {
        if (buffer !== wasm.memory.buffer) {
            buffer = wasm.memory.buffer
            views = {
                state: new Float32Array(buffer, ptrs.state, lengths.state),
                target: new Float32Array(buffer, ptrs.target, lengths.target),
                out: new Float32Array(buffer, ptrs.out, lengths.out),
                params: new Float32Array(buffer, ptrs.params, lengths.params),
                ray: new Float32Array(buffer, ptrs.ray, lengths.ray),
            }
        }
        return views[name]
    }

    view("state").fill(0)
    view("target").fill(0)
    view("out").fill(0)
    view("params").fill(0)

    return {
        count,
        state: () => view("state"),
        target: () => view("target"),
        matrices: () => view("out"),
        params: () => view("params"),
        step() {
            wasm.sim_step(
                ptrs.state,
                lengths.state,
                ptrs.target,
                lengths.target,
                ptrs.out,
                lengths.out,
                ptrs.params,
                lengths.params
            )
        },
        blast(origin, direction, reach, power) {
            const ray = view("ray")
            ray[0] = origin[0]
            ray[1] = origin[1]
            ray[2] = origin[2]
            ray[3] = direction[0]
            ray[4] = direction[1]
            ray[5] = direction[2]
            return wasm.sim_blast(ptrs.state, lengths.state, ptrs.ray, lengths.ray, reach, power) >>> 0
        },
    }
}
