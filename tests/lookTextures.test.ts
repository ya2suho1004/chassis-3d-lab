// 바깥 바닥 밝기 그림(설계 2026-11-11 §4.6): 점마다 계산해 만든다 — 값 범위, 방향, 그래픽 장치로 올라가는지
import { describe, expect, test } from 'vitest'
import * as THREE from 'three'
import { hallFalloffAt, hallFalloffTexture } from '../src/scene/look/lookTextures'

describe('바깥 바닥 밝기', () => {
  const zones = [{ xMin: 0, xMax: 18, zMin: 0, zMax: 14 }, { xMin: 14, xMax: 18, zMin: 14, zMax: 24 }]
  test('실습장 안과 바로 둘레는 가장 밝다', () => {
    expect(hallFalloffAt(9, 7, zones)).toBe(255)
    expect(hallFalloffAt(16, 20, zones)).toBe(255)
    expect(hallFalloffAt(-1, 7, zones)).toBe(255)
  })
  test('멀어질수록 어두워지고 6.8 m 밖은 140에서 멈춘다', () => {
    expect(hallFalloffAt(-4, 7, zones)).toBeLessThan(255); expect(hallFalloffAt(-4, 7, zones)).toBeGreaterThan(140)
    expect(hallFalloffAt(-7, 7, zones)).toBeCloseTo(140, 6)
    expect(hallFalloffAt(-9.5, 7, zones)).toBeCloseTo(140, 6)
    expect(hallFalloffAt(-3, 7, zones)).toBeGreaterThan(hallFalloffAt(-5, 7, zones))
  })
})

describe('그림 만들기(캔버스 없이)', () => {
  const hall = { xMin: -10, xMax: 18, zMin: 0, zMax: 30 }
  test('그래픽 장치로 올라가게 표시돼 있고(안 그러면 빈 그림으로 보인다), 밝기를 곱하는 그림이라 sRGB이고, 가장자리에서 멈춘다. 같은 배치면 한 장을 함께 쓴다', () => {
    const t = hallFalloffTexture(hall, [hall])
    expect(t.version).toBeGreaterThan(0); expect(t.colorSpace).toBe(THREE.SRGBColorSpace)
    expect(t.wrapS).toBe(THREE.ClampToEdgeWrapping); expect(t.wrapT).toBe(THREE.ClampToEdgeWrapping); expect(t.anisotropy).toBe(1)
    expect(hallFalloffTexture(hall, [hall])).toBe(t)
  })
  test('북쪽(z 최소)이 맨 윗줄(v = 1)', () => {
    const d = hallFalloffTexture(hall, [{ xMin: 0, xMax: 18, zMin: 0, zMax: 14 }]).image.data as Uint8Array, n = 128
    const at = (col: number, row: number) => d[(row * n + col) * 4]!
    expect(at(n - 2, n - 2)).toBe(255)
    expect(at(n - 2, 1)).toBeLessThan(160)
  })
})
