"use client";

import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { BackSide, Euler, MathUtils, Matrix4, PlaneGeometry, Quaternion, Vector3, type Group, type Mesh, type Texture } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { clothTexture, coverTexture, pageEdgeTexture, pageTextures, spineTexture } from "./book-textures";

/**
 * A stack of hardbacks. Drag to turn the stack, click a book to pull it out and open it,
 * click again to turn the page; click elsewhere or press Escape to put it back.
 *
 * Each book is modelled as it is read (front board facing +z, spine at -x) and then laid
 * flat in the stack with its spine towards the camera.
 */
type Spec = { title: string; color: string; width: number; length: number; thickness: number; x: number; y: number; turn: number };

const BOOKS: Spec[] = [
  { title: "Engineering Mathematics", color: "#7a4a2a", width: 2.1, length: 3, thickness: 0.55, x: 0, y: -0.85, turn: 0.08 },
  { title: "Data Structures", color: "#1d4252", width: 1.95, length: 2.7, thickness: 0.45, x: 0.08, y: -0.33, turn: -0.13 },
  { title: "Modern Physics", color: "#7d2422", width: 1.8, length: 2.5, thickness: 0.5, x: -0.05, y: 0.17, turn: 0.16 },
  { title: "World Literature", color: "#b08d4f", width: 1.6, length: 2.3, thickness: 0.4, x: 0, y: 0.9, turn: -0.24 },
];

const BOARD = 0.065; // thickness of a cover board
const LAST_SPREAD = 2;
const LEAF_SEGMENTS = 24;
const CAMERA = new Vector3(0, 1.5, 6.2);

const FLAT = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(0, 0, -1), new Vector3(-1, 0, 0), new Vector3(0, 1, 0)));
const READING = new Quaternion().setFromEuler(new Euler(-Math.atan2(CAMERA.y, CAMERA.z), 0, 0));
const UP = new Vector3(0, 1, 0);

type Shared = { cloth: Texture; edgeSide: Texture; edgeEnd: Texture; pages: Texture[] };
type Orbit = { yaw: number; pitch: number };

/** A page in mid-turn: bends from the spine so that its free edge trails behind. */
function bend(geometry: PlaneGeometry, width: number, progress: number, mirrored: boolean) {
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const angle = progress * Math.PI;
  const curl = Math.sin(progress * Math.PI) * 1.1;
  const step = width / LEAF_SEGMENTS;
  let x = 0;
  let z = 0;
  for (let column = 0; column <= LEAF_SEGMENTS; column++) {
    for (const row of [0, 1]) {
      const i = row * (LEAF_SEGMENTS + 1) + column;
      position.setXYZ(i, x, position.getY(i), z);
      uv.setX(i, mirrored ? 1 - column / LEAF_SEGMENTS : column / LEAF_SEGMENTS);
    }
    const local = angle - curl * (column / LEAF_SEGMENTS);
    x += Math.cos(local) * step;
    z += Math.max(0, Math.sin(local)) * step;
  }
  position.needsUpdate = uv.needsUpdate = true;
  geometry.computeVertexNormals();
}

function Leaf({ width, length, z, front, back, onDone }: { width: number; length: number; z: number; front: Texture; back: Texture; onDone: () => void }) {
  const frontMesh = useRef<Mesh>(null);
  const backMesh = useRef<Mesh>(null);
  const progress = useRef(0);
  const done = useRef(false);
  const shapes = useMemo(() => [new PlaneGeometry(width, length, LEAF_SEGMENTS, 1), new PlaneGeometry(width, length, LEAF_SEGMENTS, 1)], [width, length]);
  useEffect(() => () => shapes.forEach((shape) => shape.dispose()), [shapes]);

  useFrame((_, delta) => {
    if (done.current || !frontMesh.current || !backMesh.current) return;
    progress.current = Math.min(1, progress.current + Math.min(delta, 0.05) * 1.4);
    const eased = MathUtils.smoothstep(progress.current, 0, 1);
    bend(frontMesh.current.geometry as PlaneGeometry, width, eased, false);
    bend(backMesh.current.geometry as PlaneGeometry, width, eased, true);
    if (progress.current === 1) {
      done.current = true;
      onDone();
    }
  });

  return (
    <group position={[-width / 2, 0, z]}>
      <mesh ref={frontMesh} geometry={shapes[0]} frustumCulled={false}><meshStandardMaterial map={front} roughness={0.9} /></mesh>
      <mesh ref={backMesh} geometry={shapes[1]} frustumCulled={false}><meshStandardMaterial map={back} roughness={0.9} side={BackSide} /></mesh>
    </group>
  );
}

type BookProps = {
  spec: Spec;
  index: number;
  shared: Shared;
  orbit: RefObject<Orbit>;
  open: boolean;
  dimmed: boolean;
  spread: number;
  still: boolean;
  onPick: (index: number) => void;
  onHover: (hovering: boolean) => void;
};

function Book({ spec, index, shared, orbit, open, dimmed, spread, still, onPick, onHover }: BookProps) {
  const { title, color, width, length, thickness } = spec;
  const group = useRef<Group>(null);
  const hinge = useRef<Group>(null);
  const spine = useRef<Group>(null);
  const amount = useRef({ out: 0, cover: 0, hover: 0, aside: 0 });
  const hovered = useRef(false);
  const [shown, setShown] = useState(0);

  const own = useMemo(() => ({
    board: new RoundedBoxGeometry(width, length, BOARD, 3, 0.02),
    spine: spineTexture(color, title, thickness, length),
    cover: coverTexture(title),
  }), [width, length, thickness, color, title]);
  useEffect(() => () => Object.values(own).forEach((item) => item.dispose()), [own]);

  const vectors = useRef({ home: new Vector3(), homeTurn: new Quaternion(), reading: new Vector3(), yaw: new Quaternion(), tilt: new Quaternion(), euler: new Euler() });

  useFrame((state, delta) => {
    if (!group.current || !hinge.current || !spine.current) return;
    const now = amount.current;
    const scratch = vectors.current;
    const dt = Math.min(delta, 0.05);
    // Pull out first and then open; close first and then put back.
    now.out = MathUtils.damp(now.out, open || now.cover > 0.25 ? 1 : 0, 4.5, dt);
    now.cover = MathUtils.damp(now.cover, open && now.out > 0.65 ? 1 : 0, 5, dt);
    now.hover = MathUtils.damp(now.hover, hovered.current && !open && !dimmed ? 1 : 0, 8, dt);
    now.aside = MathUtils.damp(now.aside, dimmed ? 1 : 0, 4, dt);
    if (!open && shown !== 0 && now.cover < 0.02) setShown(0);

    // Where the book sits in the (turned) stack.
    const time = state.clock.elapsedTime;
    const isTop = index === BOOKS.length - 1;
    const float = isTop && !still ? Math.sin(time * 1.3) * 0.07 : 0;
    scratch.tilt.setFromEuler(scratch.euler.set(orbit.current.pitch, orbit.current.yaw, 0));
    scratch.home.set(spec.x, spec.y + float, now.hover * 0.4).applyQuaternion(scratch.tilt);
    scratch.homeTurn.copy(scratch.tilt).multiply(scratch.yaw.setFromAxisAngle(UP, spec.turn)).multiply(FLAT);
    scratch.home.z -= now.aside * 2.4;

    // Where it is read: in front of the camera, sized so that the spread fits the canvas.
    scratch.reading.set(0, 0.35, 1.4);
    const view = state.viewport.getCurrentViewport(state.camera, scratch.reading);
    const scale = Math.min((view.width * 0.9) / (width * 2), (view.height * 0.84) / length);
    // The spread is centred on the spine, half a page left of the book's own centre.
    scratch.reading.x += (width / 2) * scale * now.cover;

    group.current.position.lerpVectors(scratch.home, scratch.reading, now.out);
    group.current.position.z += Math.sin(now.out * Math.PI) * 0.7;
    group.current.quaternion.slerpQuaternions(scratch.homeTurn, READING, now.out);
    group.current.scale.setScalar(MathUtils.lerp(1, scale, now.out));

    hinge.current.rotation.y = -Math.PI * now.cover;
    spine.current.scale.z = (thickness - BOARD * 2 * now.cover) / thickness;
    spine.current.position.z = -BOARD * now.cover;
  });

  const turning = open && shown < spread;
  const { pages } = shared;
  const pageWidth = width - 0.07;
  const pageLength = length - 0.1;
  const pageTop = thickness / 2 - BOARD;
  const block = thickness - BOARD * 2;
  const binding = <meshStandardMaterial color={color} roughness={0.62} bumpMap={shared.cloth} bumpScale={1.4} />;

  return (
    <group
      ref={group}
      onClick={(event: ThreeEvent<MouseEvent>) => {
        event.stopPropagation();
        if (event.delta < 6) onPick(index); // a drag is not a click
      }}
      onPointerOver={(event) => { event.stopPropagation(); hovered.current = true; onHover(true); }}
      onPointerOut={() => { hovered.current = false; onHover(false); }}
    >
      {/* Back board */}
      <mesh castShadow receiveShadow geometry={own.board} position={[0, 0, -thickness / 2 + BOARD / 2]}>{binding}</mesh>

      {/* Page block */}
      <mesh castShadow receiveShadow position={[-0.035, 0, 0]}>
        <boxGeometry args={[pageWidth, pageLength, block]} />
        <meshStandardMaterial attach="material-0" map={shared.edgeSide} roughness={0.9} />
        <meshStandardMaterial attach="material-1" map={shared.edgeSide} roughness={0.9} />
        <meshStandardMaterial attach="material-2" map={shared.edgeEnd} roughness={0.9} />
        <meshStandardMaterial attach="material-3" map={shared.edgeEnd} roughness={0.9} />
        <meshStandardMaterial attach="material-4" map={pages[(turning ? shown + 1 : shown) * 2 + 1]} roughness={0.9} />
        <meshStandardMaterial attach="material-5" color="#efe5cf" roughness={0.9} />
      </mesh>

      {/* Rounded spine */}
      <group ref={spine}>
        <mesh castShadow position={[-width / 2 + 0.01, 0, 0]} scale={[0.36, 1, 1]}>
          <cylinderGeometry args={[thickness / 2, thickness / 2, length, 32, 1, false, Math.PI, Math.PI]} />
          <meshStandardMaterial attach="material-0" map={own.spine} roughness={0.55} bumpMap={shared.cloth} bumpScale={1} />
          <meshStandardMaterial attach="material-1" color={color} roughness={0.62} />
          <meshStandardMaterial attach="material-2" color={color} roughness={0.62} />
        </mesh>
      </group>

      {/* Front board, hinged at the spine */}
      <group ref={hinge} position={[-width / 2, 0, pageTop]}>
        <group position={[width / 2, 0, BOARD / 2]}>
          <mesh castShadow receiveShadow geometry={own.board}>{binding}</mesh>
          <mesh position={[0, 0, BOARD / 2 + 0.002]}>
            <planeGeometry args={[width - 0.08, length - 0.08]} />
            <meshStandardMaterial map={own.cover} transparent metalness={0.55} roughness={0.35} />
          </mesh>
          <mesh position={[-0.035, 0, -BOARD / 2 - 0.002]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[pageWidth, pageLength]} />
            <meshStandardMaterial map={pages[shown * 2]} roughness={0.9} />
          </mesh>
        </group>
      </group>

      {turning && <Leaf key={shown} width={pageWidth} length={pageLength} z={pageTop + 0.006} front={pages[shown * 2 + 1]} back={pages[shown * 2 + 2]} onDone={() => setShown(shown + 1)} />}
    </group>
  );
}

function Stack({ still }: { still: boolean }) {
  const get = useThree((state) => state.get);
  const orbit = useRef<Orbit>({ yaw: -0.35, pitch: 0.04 });
  const drag = useRef({ active: false, x: 0, y: 0, yaw: -0.35, pitch: 0.04 });
  const hovering = useRef(false);
  const [reading, setReading] = useState<{ index: number; spread: number } | null>(null);

  const shared = useMemo<Shared>(() => ({ cloth: clothTexture(), edgeSide: pageEdgeTexture(true), edgeEnd: pageEdgeTexture(false), pages: pageTextures() }), []);
  useEffect(() => () => [shared.cloth, shared.edgeSide, shared.edgeEnd, ...shared.pages].forEach((texture) => texture.dispose()), [shared]);

  const cursor = () => {
    get().gl.domElement.style.cursor = drag.current.active ? "grabbing" : hovering.current ? "pointer" : "grab";
  };

  useEffect(() => {
    const canvas = get().gl.domElement;
    const down = (event: PointerEvent) => {
      Object.assign(drag.current, { active: true, x: event.clientX, y: event.clientY });
      canvas.style.cursor = "grabbing";
    };
    const move = (event: PointerEvent) => {
      const from = drag.current;
      if (!from.active) return;
      from.yaw += (event.clientX - from.x) * 0.01;
      from.pitch = MathUtils.clamp(from.pitch + (event.clientY - from.y) * 0.005, -0.2, 0.2);
      from.x = event.clientX;
      from.y = event.clientY;
    };
    const up = () => {
      drag.current.active = false;
      canvas.style.cursor = "grab";
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setReading(null);
    };
    canvas.style.cursor = "grab";
    canvas.style.touchAction = "pan-y";
    canvas.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("keydown", key);
    return () => {
      canvas.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("keydown", key);
    };
  }, [get]);

  useFrame((state, delta) => {
    // A slow idle sway, leaning towards the pointer, on top of wherever the stack was dragged.
    const sway = still ? 0 : Math.sin(state.clock.elapsedTime * 0.4) * 0.1 + state.pointer.x * 0.12;
    orbit.current.yaw = MathUtils.damp(orbit.current.yaw, drag.current.yaw + sway, 6, delta);
    orbit.current.pitch = MathUtils.damp(orbit.current.pitch, drag.current.pitch, 6, delta);
  });

  const pick = (index: number) => {
    setReading((current) => {
      if (current?.index !== index) return { index, spread: 0 };
      return current.spread < LAST_SPREAD ? { index, spread: current.spread + 1 } : null;
    });
  };

  return (
    // Clicks that hit no book bubble up as "missed" and close the open one.
    <group onPointerMissed={() => setReading(null)}>
      {BOOKS.map((spec, index) => (
        <Book
          key={spec.title}
          spec={spec}
          index={index}
          shared={shared}
          orbit={orbit}
          open={reading?.index === index}
          dimmed={reading !== null && reading.index !== index}
          spread={reading?.index === index ? reading.spread : 0}
          still={still}
          onPick={pick}
          onHover={(value) => { hovering.current = value; cursor(); }}
        />
      ))}
      <mesh receiveShadow position={[0, -1.14, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <planeGeometry args={[12, 12]} />
        <shadowMaterial opacity={0.35} />
      </mesh>
    </group>
  );
}

export default function BookScene() {
  const [still] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  return (
    <Canvas aria-hidden="true" shadows="percentage" dpr={[1, 2]} camera={{ position: CAMERA.toArray(), fov: 38 }} onCreated={({ camera }) => camera.lookAt(0, 0, 0)} gl={{ alpha: true, antialias: true }}>
      <hemisphereLight args={["#fff4e0", "#2a2018", 1.3]} />
      <directionalLight castShadow position={[3, 6, 4]} intensity={2} color="#fff1d6" shadow-mapSize={[1024, 1024]} shadow-bias={-0.0005} shadow-normalBias={0.02} />
      <directionalLight position={[-5, 2, -3]} intensity={0.9} color="#c9d8ff" />
      <Stack still={still} />
    </Canvas>
  );
}
