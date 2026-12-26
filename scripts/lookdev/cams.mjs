// 고정 구도(위치·보는 곳·화각. x = 동, y = 위, z = 남, 단위 m). 배치가 바뀌면 여기를 고친다. lookdev.mjs(개발 서버)와 still(정적 묶음)이 함께 쓴다
export const CAMS = {
  hero: { pos: [-1.2, 2.3, 9.0], target: [8.5, 0.8, 5.5], fov: 50 },
  top: { pos: [-3.5, 11.5, 19], target: [9.5, 0, 6.5], fov: 50 },
  tester: { pos: [14.3, 1.8, 12.3], target: [16.4, 0.8, 8.4], fov: 50 },
  carclose: { pos: [14.6, 1.5, 9.9], target: [16.0, 0.9, 7.4], fov: 50 },
  lifttop: { pos: [8, 9.5, 17], target: [8, 0, 9.2], fov: 45 },
  turncar: { pos: [1.2, 1.5, 7.6], target: [4.4, 0.6, 4.4], fov: 50 },
  lifts: { pos: [0.5, 2.0, 14.5], target: [8, 0.6, 10.2], fov: 50 },
  graze: { pos: [-0.5, 0.7, 8.6], target: [10, 0.5, 6.0], fov: 45 },
  north: { pos: [7.5, 1.7, 6.0], target: [6.5, 1.0, 1.2], fov: 55 },
  bench: { pos: [15.6, 1.5, 2.6], target: [17.65, 0.95, 1.9], fov: 45 },
  // 공간 채우기(설계 docs/superpowers/specs/2026-11-14-space-fill-design.md): 트인 쪽 너머 이웃 구역과 북·동 벽을 비춘다
  westview: { pos: [9, 1.6, 7], target: [-6, 1.2, 7], fov: 55 },
  southview: { pos: [8, 1.6, 5], target: [8, 1.0, 20], fov: 55 },
  northwall: { pos: [9, 1.6, 9.5], target: [9, 1.5, 0], fov: 60 },
  eastwide: { pos: [10.5, 1.7, 13.0], target: [18.15, 1.4, 7.0], fov: 60 },
  southwest: { pos: [7.0, 1.6, 12.6], target: [-3.0, 1.0, 22.0], fov: 55 },
}
