import * as THREE from "three";

/**
 * Procedural tournament chess clock, built from primitives (img2threejs conventions:
 * a Group factory, spec data kept apart from renderer objects, canvas textures, no mesh files).
 * Stylised: a digital twin-face clock with a slanted front and two top levers.
 */

export interface ChessClockSpec {
  width: number; // body width (x)
  depth: number; // body depth (z)
  frontHeight: number; // height at the slanted front's top edge
  backHeight: number;
  slant: number; // how far the front's top edge sits back from its bottom edge
  bodyColor: string;
  bezelColor: string;
  leverColor: string;
  faceSize: [number, number];
  faceGap: number;
  textureSize: [number, number];
}

export const DEFAULT_CLOCK_SPEC: ChessClockSpec = {
  width: 3.4,
  depth: 1.35,
  frontHeight: 1.0,
  backHeight: 1.16,
  slant: 0.26,
  bodyColor: "#1b1d1f",
  bezelColor: "#2a2d30",
  leverColor: "#3a3e42",
  faceSize: [1.36, 0.66],
  faceGap: 0.18,
  textureSize: [680, 330],
};

export interface ChessClockModel {
  group: THREE.Group;
  faces: { white: FaceHandle; black: FaceHandle };
  levers: { white: THREE.Object3D; black: THREE.Object3D };
  /** Raise the leader's lever, press the other one. */
  setLeader(side: "white" | "black" | "tie" | null): void;
  /** Ease levers toward their targets; call every frame. */
  tick(dt: number): void;
  dispose(): void;
}

export interface FaceHandle {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
}

function makeFace(spec: ChessClockSpec): FaceHandle {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = spec.textureSize;
  const ctx = canvas.getContext("2d")!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { canvas, ctx, texture };
}

export function createChessClockModel(spec: ChessClockSpec = DEFAULT_CLOCK_SPEC): ChessClockModel {
  const group = new THREE.Group();
  group.name = "ChessClock";
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T) => (disposables.push(o), o);

  const { width, depth, frontHeight, backHeight, slant } = spec;

  /* Body: side profile (depth × height) extruded across the width. */
  const profile = new THREE.Shape();
  profile.moveTo(0, 0);
  profile.lineTo(depth, 0); // bottom, back → front
  profile.lineTo(depth - slant, frontHeight); // slanted front face
  profile.lineTo(0, backHeight); // sloped top
  profile.closePath();

  const bodyGeo = track(
    new THREE.ExtrudeGeometry(profile, { depth: width, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 3 }),
  );
  // Shape X → world +Z (front), extrusion → world X.
  bodyGeo.rotateY(-Math.PI / 2);
  bodyGeo.translate(width / 2, 0, -depth / 2);
  const bodyMat = track(new THREE.MeshStandardMaterial({ color: spec.bodyColor, roughness: 0.55, metalness: 0.05 }));
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  /* Feet */
  const footGeo = track(new THREE.BoxGeometry(0.5, 0.06, depth * 0.8));
  const footMat = track(new THREE.MeshStandardMaterial({ color: "#0f1011", roughness: 0.9 }));
  for (const x of [-width / 2 + 0.45, width / 2 - 0.45]) {
    const foot = new THREE.Mesh(footGeo, footMat);
    foot.position.set(x, -0.03, 0);
    group.add(foot);
  }

  /* Front face plane: midpoint of the slant, tilted back by the slant angle. */
  const tilt = Math.atan2(slant, frontHeight);
  const frontMid = new THREE.Vector3(0, frontHeight / 2, depth / 2 - slant / 2);
  const normal = new THREE.Vector3(0, Math.sin(tilt), Math.cos(tilt));

  const [fw, fh] = spec.faceSize;
  const bezelGeo = track(new THREE.PlaneGeometry(fw + 0.1, fh + 0.1));
  const bezelMat = track(new THREE.MeshStandardMaterial({ color: spec.bezelColor, roughness: 0.4 }));
  const faceGeo = track(new THREE.PlaneGeometry(fw, fh));

  const mkFace = (x: number) => {
    const handle = makeFace(spec);
    track(handle.texture);
    const mat = track(
      new THREE.MeshStandardMaterial({ map: handle.texture, roughness: 0.35, metalness: 0, emissive: "#ffffff", emissiveMap: handle.texture, emissiveIntensity: 0.18 }),
    );
    const bezel = new THREE.Mesh(bezelGeo, bezelMat);
    bezel.position.copy(frontMid).addScaledVector(normal, 0.045).setX(x);
    bezel.rotation.x = -tilt;
    group.add(bezel);
    const face = new THREE.Mesh(faceGeo, mat);
    face.position.copy(frontMid).addScaledVector(normal, 0.052).setX(x);
    face.rotation.x = -tilt;
    group.add(face);
    return handle;
  };
  const off = fw / 2 + spec.faceGap / 2;
  const faces = { white: mkFace(-off), black: mkFace(off) };

  /* Levers on the sloped top. */
  const topAt = (z01: number) => backHeight + (frontHeight - backHeight) * z01; // z01: 0 back → 1 front edge
  const leverGeo = track(new THREE.BoxGeometry(0.62, 0.14, 0.34));
  const capGeo = track(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 24));
  const leverMat = track(new THREE.MeshStandardMaterial({ color: spec.leverColor, roughness: 0.45, metalness: 0.2 }));
  const capMat = track(new THREE.MeshStandardMaterial({ color: "#c9d3b8", roughness: 0.6 }));
  const mkLever = (x: number) => {
    const pivot = new THREE.Group();
    const y = topAt(0.45);
    pivot.position.set(x, y, -depth / 2 + depth * 0.45);
    const lever = new THREE.Mesh(leverGeo, leverMat);
    lever.castShadow = true;
    lever.position.y = 0.07;
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.y = 0.165;
    pivot.add(lever, cap);
    group.add(pivot);
    return pivot;
  };
  const levers = { white: mkLever(-off), black: mkLever(off) };

  /* Brand plate between the faces. */
  const plateGeo = track(new THREE.PlaneGeometry(0.08, fh * 0.7));
  const plateMat = track(new THREE.MeshStandardMaterial({ color: "#3a3e42", roughness: 0.5 }));
  const plate = new THREE.Mesh(plateGeo, plateMat);
  plate.position.copy(frontMid).addScaledVector(normal, 0.046).setX(0);
  plate.rotation.x = -tilt;
  group.add(plate);

  const target = { white: 0, black: 0 };
  const setLeader: ChessClockModel["setLeader"] = (side) => {
    // In a real clock the running side's lever is up. Here the leader's lever is up.
    target.white = side === "white" ? 0.09 : side === "tie" || side === null ? 0.04 : -0.02;
    target.black = side === "black" ? 0.09 : side === "tie" || side === null ? 0.04 : -0.02;
  };
  setLeader(null);

  const tick = (dt: number) => {
    const k = 1 - Math.exp(-dt * 8);
    levers.white.position.y += (topAt(0.45) + target.white - levers.white.position.y) * k;
    levers.black.position.y += (topAt(0.45) + target.black - levers.black.position.y) * k;
  };

  return {
    group,
    faces,
    levers,
    setLeader,
    tick,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
