/**
 * The geometry of each piece shape, built once on demand. Every geometry is
 * centred on the piece's body, with studs rising above it, so a piece's
 * position is the centre of its bounding box without the studs.
 */
import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { shapeSize, type Shape } from "./builder"

const STUD_R = 0.3
const STUD_H = 0.2
/** Pieces are a hair smaller than their grid cell, so seams read as seams. */
const GAP = 0.018

function merge(parts: THREE.BufferGeometry[]) {
    const merged = mergeGeometries(parts.map(part => (part.index ? part.toNonIndexed() : part)))
    if (!merged) throw new Error("kinds: could not merge a piece geometry")
    return merged
}

/** One stud per grid cell of a w x d footprint, on a surface at height `top`. */
function studs(w: number, d: number, top: number) {
    const out: THREE.BufferGeometry[] = []
    for (let i = 0; i < w; i++)
        for (let j = 0; j < d; j++) {
            const stud = new THREE.CylinderGeometry(STUD_R, STUD_R, STUD_H, 14)
            stud.translate(i - w / 2 + 0.5, top + STUD_H / 2, j - d / 2 + 0.5)
            out.push(stud)
        }
    return out
}

const slab = (w: number, h: number, d: number) => new RoundedBoxGeometry(w - GAP, h, d - GAP, 1, 0.045)

/**
 * A solid with a convex side profile, given as (z, y) points, stretched
 * `width` along x. Flat-shaded, with every face wound to point outward.
 */
function prism(profile: [number, number][], width: number) {
    const hw = width / 2
    const corners: [number, number, number][][] = []
    const at = (x: number, [z, y]: [number, number]): [number, number, number] => [x, y, z]

    // The two end caps, as fans, then one quad per profile edge.
    for (let i = 1; i < profile.length - 1; i++) {
        corners.push([at(hw, profile[0]), at(hw, profile[i]), at(hw, profile[i + 1])])
        corners.push([at(-hw, profile[0]), at(-hw, profile[i]), at(-hw, profile[i + 1])])
    }
    profile.forEach((point, i) => {
        const next = profile[(i + 1) % profile.length]
        corners.push([at(-hw, point), at(hw, point), at(hw, next)])
        corners.push([at(-hw, point), at(hw, next), at(-hw, next)])
    })

    const middle = new THREE.Vector3()
    profile.forEach(([z, y]) => middle.add(new THREE.Vector3(0, y, z)))
    middle.divideScalar(profile.length)

    const positions: number[] = []
    const normals: number[] = []
    const uvs: number[] = []
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    const c = new THREE.Vector3()
    const n = new THREE.Vector3()
    for (const triangle of corners) {
        a.fromArray(triangle[0])
        b.fromArray(triangle[1])
        c.fromArray(triangle[2])
        n.copy(b).sub(a).cross(c.clone().sub(a)).normalize()
        const outward = n.dot(a.clone().add(b).add(c).divideScalar(3).sub(middle)) >= 0
        if (!outward) n.negate()
        for (const v of outward ? [a, b, c] : [a, c, b]) {
            positions.push(v.x, v.y, v.z)
            normals.push(n.x, n.y, n.z)
            uvs.push(0, 0)
        }
    }
    const made = new THREE.BufferGeometry()
    made.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
    made.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3))
    made.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2))
    return made
}

/**
 * A slope `w` studs wide that runs `run` studs down toward +z. A slope
 * running two studs keeps a flat, studded back row; a one-stud slope is all
 * ramp.
 */
function slope(w: number, run: number, h: number) {
    const half = run / 2 - GAP / 2
    const lip = 0.22
    const ridge = run === 1 ? -half + 0.1 : 0
    const body = prism(
        [
            [-half, -h / 2],
            [half, -h / 2],
            [half, -h / 2 + lip],
            [ridge, h / 2],
            [-half, h / 2],
        ],
        w - GAP
    )
    if (run === 1) return body
    return merge([body, ...studs(w, 1, h / 2).map(stud => stud.translate(0, 0, -run / 2 + 0.5))])
}

function make(shape: Shape): THREE.BufferGeometry {
    const { w, d, h } = shapeSize(shape)
    const family = shape.replace(/\d+$/, "")
    const r = w / 2 - GAP
    switch (family) {
        case "b":
        case "p":
            return merge([slab(w, h, d), ...studs(w, d, h / 2)])
        case "t":
            return slab(w, h, d)
        case "s":
            return slope(w, d, h)
        case "r":
        case "rp": {
            // Only the studs that fit on the round top.
            const fits = studs(w, w, h / 2).filter(stud => {
                stud.computeBoundingSphere()
                const { x, z } = stud.boundingSphere!.center
                return Math.hypot(x, z) <= r
            })
            return merge([new THREE.CylinderGeometry(r, r, h, w === 1 ? 20 : 32), ...fits])
        }
        case "c": {
            // A cone narrows by one stud all round, down to a top just wide enough for a stud.
            const top = w === 1 ? STUD_R : w === 2 ? 0.5 : w / 2 - 1
            const across = w <= 2 ? 1 : w - 2
            return merge([new THREE.CylinderGeometry(top, r, h, w === 1 ? 20 : 32), ...studs(across, across, h / 2)])
        }
        case "d": {
            const dome = new THREE.SphereGeometry(r, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2)
            dome.scale(1, h / r, 1)
            dome.translate(0, -h / 2, 0)
            const base = new THREE.CircleGeometry(r, 28)
            base.rotateX(Math.PI / 2)
            base.translate(0, -h / 2, 0)
            return merge([dome, base])
        }
        default:
            throw new Error(`kinds: no geometry for "${shape}"`)
    }
}

const cache = new Map<Shape, THREE.BufferGeometry>()

export function geometry(shape: Shape) {
    let made = cache.get(shape)
    if (!made) {
        made = make(shape)
        cache.set(shape, made)
    }
    return made
}
