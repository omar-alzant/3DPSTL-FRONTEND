// 3D view for the plate tool: the print bed with every uploaded object on it.
// Click an object to select it and drag it to move it. Tools (also from the keyboard):
// M move, R rotate, S scale (handles on the selected object), C cut (a plane at a height), U measure (two clicks).
import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Grid, Line, TransformControls, Html } from '@react-three/drei';
import * as THREE from 'three';
import { useTheme } from '../../context/ThemeContext';
import { hasWebGL } from '../lib/webgl.js';
import NoWebGL from '../components/NoWebGL.jsx';

function Rig({ bed, height = 0, fitKey, apiRef }) {
  const { camera, controls, gl, raycaster } = useThree();
  apiRef.current = {
    controls,
    /** the point on the bed (z = 0) under the pointer */
    bedPoint(clientX, clientY) {
      const rect = gl.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      return raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), new THREE.Vector3());
    },
  };
  useEffect(() => {
    if (!controls) return;
    // tall models: step back so they fit in the view too
    const d = Math.max(bed, height * 1.35) * 1.55;
    controls.target.set(0, 0, Math.max(10, height / 2));
    camera.position.set(0, -d * 0.95, d * 0.75);
    camera.near = 0.5;
    camera.far = d * 30;
    camera.updateProjectionMatrix();
    controls.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, controls, bed]);
  return null;
}

export const CUT_UP = '#1ec8d8';
export const CUT_LOW = '#d94fd9';

function Obj({ obj, matrix, selected, outside, onDown, onUp, clipZ }) {
  const ref = useRef();
  useEffect(() => {
    if (ref.current) { ref.current.matrix.copy(matrix); ref.current.matrixWorldNeedsUpdate = true; }
  }, [matrix]);
  // cutting: the part above the plane in one colour, the part below in another
  const planes = useMemo(() => (clipZ === undefined ? null : {
    up: [new THREE.Plane(new THREE.Vector3(0, 0, 1), -clipZ)],
    low: [new THREE.Plane(new THREE.Vector3(0, 0, -1), clipZ)],
  }), [clipZ]);
  return (
    <group ref={ref} matrixAutoUpdate={false} onPointerDown={(e) => onDown(obj.id, e)} onPointerUp={(e) => onUp(obj.id, e)}>
      {planes ? obj.parts.flatMap((p, i) => [
        <mesh key={`u${i}`} geometry={p.geometry}>
          <meshStandardMaterial color={CUT_UP} roughness={0.5} metalness={0.05} clippingPlanes={planes.up} side={THREE.DoubleSide} />
        </mesh>,
        <mesh key={`l${i}`} geometry={p.geometry}>
          <meshStandardMaterial color={CUT_LOW} roughness={0.5} metalness={0.05} clippingPlanes={planes.low} side={THREE.DoubleSide} />
        </mesh>,
      ]) : obj.parts.map((p, i) => (
        <mesh key={i} geometry={p.geometry}>
          <meshStandardMaterial
            color={p.color}
            roughness={0.5}
            metalness={0.05}
            emissive={outside ? '#ff2d55' : selected ? '#6a4dff' : '#000000'}
            emissiveIntensity={outside ? 0.35 : selected ? 0.16 : 0}
          />
        </mesh>
      ))}
    </group>
  );
}

/** a stand-in object that lives in the scene (so the handles always have something real to hold) */
function useProxy(x, y, z, dragging) {
  const ref = useRef();
  useEffect(() => {
    const o = ref.current;
    if (!o || dragging.current) return;
    o.position.set(x, y, z);
    o.quaternion.identity();
    o.scale.set(1, 1, 1);
    o.updateMatrixWorld();
  });
  return ref;
}

/** an up/down arrow to drag the cut plane */
function CutHandle({ x, y, z, max, onChange }) {
  const dragging = useRef(false);
  const proxy = useProxy(x, y, z, dragging);
  return (
    <>
      <object3D ref={proxy} />
      <TransformControls object={proxy} mode="translate" space="world" showX={false} showY={false} size={1}
        onMouseDown={() => { dragging.current = true; }}
        onMouseUp={() => { dragging.current = false; }}
        onObjectChange={() => {
          const o = proxy.current;
          if (!dragging.current || !o) return;
          const v = Math.max(0, Math.min(max, o.position.z));
          o.position.set(x, y, v);
          onChange(Math.round(v * 10) / 10);
        }}
      />
    </>
  );
}

/** move / rotate / scale handles on a stand-in object at the middle of the selected model */
function Gizmo({ mode, obj, box, onStart, onChange, onEnd }) {
  const dragging = useRef(false);
  const proxy = useProxy(obj.x, obj.y, box.size[2] / 2, dragging);
  const tc = { move: 'translate', rotate: 'rotate', scale: 'scale' }[mode];
  return (
    <>
      <object3D ref={proxy} />
      <TransformControls
        key={tc}
        object={proxy}
        mode={tc}
        space="world"
        showZ={tc !== 'translate'}
        size={1.1}
        onMouseDown={() => { dragging.current = true; onStart(); }}
        onMouseUp={() => { dragging.current = false; onEnd(); }}
        onObjectChange={() => dragging.current && proxy.current && onChange(proxy.current)}
      />
    </>
  );
}

function PlateScene({ objects, matrices, boxes, outside, selectedId, onSelect, onMove, bed, fitKey, apiRef, mode, gizmo, cut, measure, onMeasure, onCutZ }) {
  const light = useTheme().theme === 'light';
  const drag = useRef(null);
  const down = useRef(null);

  useEffect(() => {
    const move = (e) => {
      const d = drag.current;
      if (!d) return;
      const p = apiRef.current?.bedPoint(e.clientX, e.clientY);
      if (!p) return;
      if (Math.hypot(e.clientX - d.cx, e.clientY - d.cy) > 3) d.moved = true;
      if (d.moved) onMove(d.id, p.x - d.dx, p.y - d.dy);
    };
    const up = () => {
      if (!drag.current) return;
      drag.current = null;
      if (apiRef.current?.controls) apiRef.current.controls.enabled = true;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, [apiRef, onMove]);

  const objDown = (id, e) => {
    down.current = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY };
    if (mode === 'measure') return; // measuring: a click adds a point (on pointer up), no moving
    e.stopPropagation();
    onSelect(id);
    if (mode === 'rotate' || mode === 'scale' || mode === 'cut') return; // handles / plane do the work
    const o = objects.find((x) => x.id === id);
    const p = apiRef.current?.bedPoint(e.nativeEvent.clientX, e.nativeEvent.clientY);
    if (!o || !p) return;
    drag.current = { id, dx: p.x - o.x, dy: p.y - o.y, cx: e.nativeEvent.clientX, cy: e.nativeEvent.clientY, moved: false };
    if (apiRef.current?.controls) apiRef.current.controls.enabled = false;
  };
  const pointUp = (e) => {
    if (mode !== 'measure' || !down.current) return;
    if (Math.hypot(e.nativeEvent.clientX - down.current.x, e.nativeEvent.clientY - down.current.y) > 5) return;
    e.stopPropagation();
    down.current = null;
    onMeasure([e.point.x, e.point.y, e.point.z]);
  };

  const h = bed / 2;
  const frame = useMemo(() => [[-h, -h, 0.05], [h, -h, 0.05], [h, h, 0.05], [-h, h, 0.05], [-h, -h, 0.05]], [h]);
  const sel = objects.find((o) => o.id === selectedId);
  const selBox = sel ? boxes[sel.id] : null;
  const m = measure || [];
  const maxH = Object.values(boxes || {}).reduce((h2, b) => Math.max(h2, b.size[2]), 0);
  const dist = m.length === 2 ? Math.hypot(m[1][0] - m[0][0], m[1][1] - m[0][1], m[1][2] - m[0][2]) : null;

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <Canvas camera={{ up: [0, 0, 1], fov: 35, position: [0, -360, 280] }} dpr={[1, 2]} gl={{ preserveDrawingBuffer: true, localClippingEnabled: true }}
        onCreated={({ gl }) => { gl.localClippingEnabled = true; }}
        onPointerMissed={(e) => { if (mode !== 'measure' && e.type === 'click') onSelect(null); }}>
        <color attach="background" args={[light ? '#ece9fd' : '#11113f']} />
        <hemisphereLight args={['#ffffff', '#8a84c8', 1.4]} />
        <directionalLight position={[60, -80, 140]} intensity={2.1} />
        <directionalLight position={[-90, 60, 60]} intensity={0.8} />
        <directionalLight position={[0, 120, -40]} intensity={0.4} />
        {objects.map((o) => (
          <Obj key={o.id} obj={o} matrix={matrices[o.id]} selected={o.id === selectedId} outside={outside.has(o.id)} onDown={objDown} onUp={(id, e) => pointUp(e)}
            clipZ={mode === 'cut' && cut && o.id === selectedId ? cut.z : undefined} />
        ))}
        <mesh position={[0, 0, -0.05]}
          onPointerDown={(e) => { down.current = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY }; }}
          onPointerUp={pointUp}>
          <planeGeometry args={[bed, bed]} />
          <meshBasicMaterial color={light ? '#ffffff' : '#1b1b55'} transparent opacity={0.55} />
        </mesh>
        <Line points={frame} color="#6a4dff" lineWidth={2} />
        <Grid
          rotation={[Math.PI / 2, 0, 0]}
          position={[0, 0, 0]}
          args={[bed, bed]}
          cellSize={10}
          sectionSize={50}
          cellColor={light ? '#d3cdf6' : '#232368'}
          sectionColor={light ? '#a99cf5' : '#3b2f9a'}
          fadeDistance={bed * 6}
        />
        {sel && selBox && gizmo && (mode === 'move' || mode === 'rotate' || mode === 'scale') && (
          <Gizmo mode={mode} obj={sel} box={selBox} onStart={gizmo.start} onChange={gizmo.change} onEnd={gizmo.end} />
        )}
        {sel && selBox && mode === 'cut' && cut && (
          <>
            <mesh position={[sel.x, sel.y, cut.z]}>
              <planeGeometry args={[selBox.size[0] + 30, selBox.size[1] + 30]} />
              <meshBasicMaterial color="#ffffff" transparent opacity={0.28} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
            <Line points={[[sel.x - selBox.size[0] / 2 - 15, sel.y - selBox.size[1] / 2 - 15, cut.z], [sel.x + selBox.size[0] / 2 + 15, sel.y - selBox.size[1] / 2 - 15, cut.z],
              [sel.x + selBox.size[0] / 2 + 15, sel.y + selBox.size[1] / 2 + 15, cut.z], [sel.x - selBox.size[0] / 2 - 15, sel.y + selBox.size[1] / 2 + 15, cut.z],
              [sel.x - selBox.size[0] / 2 - 15, sel.y - selBox.size[1] / 2 - 15, cut.z]]} color="#ffffff" lineWidth={1.5} />
            {onCutZ && <CutHandle x={sel.x} y={sel.y} z={cut.z} max={selBox.size[2]} onChange={onCutZ} />}
          </>
        )}
        {m.map((p, i) => (
          <mesh key={i} position={p} renderOrder={11}>
            <sphereGeometry args={[1.4, 16, 12]} />
            <meshBasicMaterial color="#ffd43b" depthTest={false} transparent />
          </mesh>
        ))}
        {dist !== null && (
          <>
            <Line points={m} color="#ffd43b" lineWidth={3} depthTest={false} renderOrder={10} transparent />
            <Html position={[(m[0][0] + m[1][0]) / 2, (m[0][1] + m[1][1]) / 2, (m[0][2] + m[1][2]) / 2]} center>
              <div className="sd-plate-measure" dir="ltr">{dist.toFixed(1)} mm</div>
            </Html>
          </>
        )}
        <OrbitControls makeDefault enableDamping />
        <Rig bed={bed} height={maxH} fitKey={fitKey} apiRef={apiRef} />
      </Canvas>
    </div>
  );
}

export default function PlateViewer(props) {
  return hasWebGL() ? <PlateScene {...props} /> : <NoWebGL />;
}
