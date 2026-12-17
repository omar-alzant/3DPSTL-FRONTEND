// 3D view for the separator editor: the piece (with its colour overlay), the cut plane preview and the paint brush.
import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Grid } from '@react-three/drei';
import * as THREE from 'three';
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh';
import { useTheme } from '../context/ThemeContext';
import { hasWebGL } from '../studio/lib/webgl.js';
import NoWebGL from '../studio/components/NoWebGL.jsx';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

function Rig({ geometry, fitKey }) {
  const { camera, controls } = useThree();
  useEffect(() => {
    if (!geometry || !controls) return;
    geometry.computeBoundingBox();
    const size = geometry.boundingBox.getSize(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z, 20);
    const dist = r * 2.4;
    controls.target.set(0, 0, size.z / 2);
    camera.position.set(dist * 0.35, -dist * 0.85, size.z / 2 + dist * 0.45);
    camera.near = Math.max(0.05, r / 500);
    camera.far = dist * 30;
    camera.updateProjectionMatrix();
    controls.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, controls]);
  return null;
}

function CutPlane({ plane, size }) {
  const q = useMemo(() => {
    if (!plane) return null;
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...plane.n));
  }, [plane]);
  if (!plane) return null;
  return (
    <mesh position={plane.point} quaternion={q} renderOrder={5}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial color="#ff3b5c" transparent opacity={0.22} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}

function Scene({ geometry, fitKey, paint, brush, onPaint, plane }) {
  const light = useTheme().theme === 'light';
  const painting = useRef(false);
  const cursor = useRef();

  useEffect(() => {
    if (geometry && !geometry.boundsTree) geometry.computeBoundsTree();
  }, [geometry]);

  useEffect(() => {
    const up = () => { painting.current = false; };
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);

  const size = useMemo(() => {
    if (!geometry) return 100;
    geometry.computeBoundingBox();
    return geometry.boundingBox.getSize(new THREE.Vector3()).length() * 1.15;
  }, [geometry]);

  const moveCursor = (e) => {
    if (!cursor.current) return;
    cursor.current.visible = !!paint;
    cursor.current.position.copy(e.point);
  };

  return (
    <>
      <color attach="background" args={[light ? '#ece9fd' : '#11113f']} />
      <hemisphereLight args={['#ffffff', '#8a84c8', 1.3]} />
      <directionalLight position={[60, -80, 140]} intensity={2.0} />
      <directionalLight position={[-90, 60, 60]} intensity={0.8} />
      <directionalLight position={[0, 120, -40]} intensity={0.5} />
      {geometry && (
        <mesh
          geometry={geometry}
          onPointerDown={(e) => {
            if (!paint || e.button !== 0) return;
            e.stopPropagation();
            painting.current = true;
            onPaint(e.point, e.shiftKey || e.altKey);
          }}
          onPointerMove={(e) => {
            moveCursor(e);
            if (paint && painting.current) { e.stopPropagation(); onPaint(e.point, e.shiftKey || e.altKey); }
          }}
          onPointerOut={() => { if (cursor.current) cursor.current.visible = false; }}
        >
          <meshStandardMaterial vertexColors roughness={0.55} metalness={0.02} />
        </mesh>
      )}
      <mesh ref={cursor} visible={false} renderOrder={6}>
        <sphereGeometry args={[brush, 24, 16]} />
        <meshBasicMaterial color="#ffd43b" wireframe transparent opacity={0.6} depthTest={false} />
      </mesh>
      <CutPlane plane={plane} size={size} />
      <Grid
        rotation={[Math.PI / 2, 0, 0]}
        position={[0, 0, -0.01]}
        args={[400, 400]}
        cellSize={5}
        sectionSize={25}
        cellColor={light ? '#d3cdf6' : '#232368'}
        sectionColor={light ? '#a99cf5' : '#3b2f9a'}
        fadeDistance={400}
        infiniteGrid
      />
      <OrbitControls
        makeDefault
        enableDamping
        mouseButtons={paint
          ? { LEFT: -1, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }
          : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
        touches={paint ? { ONE: -1, TWO: THREE.TOUCH.DOLLY_ROTATE } : { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
      />
      <Rig geometry={geometry} fitKey={fitKey} />
    </>
  );
}

export default function SeparatorViewer(props) {
  if (!hasWebGL()) return <NoWebGL />;
  return (
    <div style={{ position: 'absolute', inset: 0, touchAction: 'none' }} onContextMenu={(e) => e.preventDefault()}>
      <Canvas camera={{ up: [0, 0, 1], fov: 35, position: [40, -160, 120] }} dpr={[1, 2]}>
        <Scene {...props} />
      </Canvas>
    </div>
  );
}
