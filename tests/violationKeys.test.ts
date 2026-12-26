// 안전 위반 이름을 기록 계약에 맞추는 순수 함수(3자 검토 2026-12-26 가-1)
import fs from 'node:fs'
import { describe, expect, test } from 'vitest'
import contract from '../docs/design/contracts/record.schema.v1.3.0.json'
import type { RecordPayload } from '../src/domain/record'
import { contractViolationTypes, isContractKey, withContractViolationTypes } from '../src/domain/violationKeys'

describe('contractViolationTypes', () => {
  test('붙임표를 밑줄로 바꾸고 횟수는 그대로 둔다', () => {
    expect(contractViolationTypes({ 's-ppe': 1, 's-lift': 2, 'a-b-c': 3 })).toEqual({ s_ppe: 1, s_lift: 2, a_b_c: 3 })
  })
  test('이미 맞는 이름은 그대로 둔다. 두 번 거쳐도 같다', () => {
    const once = contractViolationTypes({ s_ppe: 1, order: 2 })
    expect(once).toEqual({ s_ppe: 1, order: 2 })
    expect(contractViolationTypes(once)).toEqual(once)
  })
  test('바꾼 뒤 이름이 겹치면 횟수를 더한다(순서와 관계없이)', () => {
    expect(contractViolationTypes({ 's-ppe': 1, s_ppe: 2 })).toEqual({ s_ppe: 3 })
    expect(contractViolationTypes({ s_ppe: 2, 's-ppe': 1, 's-lift': 0 })).toEqual({ s_ppe: 3, s_lift: 0 })
    expect(contractViolationTypes({ toString: 1 } as unknown as Record<string, number>)).toEqual({ toString: 1 })
  })
  test('빈 값은 빈 값이고, 입력 객체를 고치지 않는다', () => {
    expect(contractViolationTypes({})).toEqual({})
    const input = Object.freeze({ 's-ppe': 1, s_ppe: 1 })
    contractViolationTypes(input)
    expect(input).toEqual({ 's-ppe': 1, s_ppe: 1 })
  })
})

describe('withContractViolationTypes', () => {
  test('바꿀 것이 없으면 같은 객체를, 있으면 그 칸만 바꾼 사본을 돌려준다', () => {
    const ok = { recordId: 'r', safetyViolationTypes: { s_ppe: 1 } } as unknown as RecordPayload
    expect(withContractViolationTypes(ok)).toBe(ok)
    const old = { recordId: 'r', safetyViolationTypes: { 's-ppe': 1 } } as unknown as RecordPayload
    expect(withContractViolationTypes(old)).toEqual({ recordId: 'r', safetyViolationTypes: { s_ppe: 1 } })
    expect(old.safetyViolationTypes).toEqual({ 's-ppe': 1 })
  })
  test('그 칸이 없거나 모양이 다른 기록은 건드리지 않는다', () => {
    for (const v of [undefined, null, [1], 'x']) {
      const p = { recordId: 'r', safetyViolationTypes: v } as unknown as RecordPayload
      expect(withContractViolationTypes(p)).toBe(p)
    }
  })
})

test('isContractKey는 기록 계약의 이름 규칙과 같다', () => {
  const re = new RegExp(contract.properties.safetyViolationTypes.propertyNames.pattern)
  for (const k of ['s-ppe', 's_ppe', 'order', '', '9a', '_a', 'a b', 'a'.repeat(64), 'a'.repeat(65), '보호구']) expect([k, isContractKey(k)]).toEqual([k, re.test(k)])
})

describe('제동력 화면의 빨간 버튼 안내(나-13)', () => {
  test('누르면 안전 위반으로 기록된다고 알린다. 보이는 조건은 그대로', () => {
    const src = fs.readFileSync('src/screens/TaskScreen.tsx', 'utf8')
    expect(src).toContain('{!isTurning && <p className="small">빨간 버튼은 실제로 하면 안 되는 위험한 조작이에요. 위험한 때 누르면 안전 위반으로 기록돼요.</p>}')
    expect(src).not.toContain('시험해 보는 용도')
  })
})
