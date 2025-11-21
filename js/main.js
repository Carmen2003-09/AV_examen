import * as THREE from 'three';

import Stats from 'three/addons/libs/stats.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { VRButton } from '../VR/VRButton.js';

console.log('Iniciando aplicación Three.js...');
console.log('URL base:', window.location.href);
console.log(
  'Directorio base:',
  window.location.pathname.substring(
    0,
    window.location.pathname.lastIndexOf('/') + 1
  )
);

const manager = new THREE.LoadingManager(
  function () {
    console.log('Todos los recursos han sido cargados');
  },
  function (url, itemsLoaded, itemsTotal) {
    console.log(
      'Progreso de carga: ' + itemsLoaded + '/' + itemsTotal + ' - ' + url
    );
  },
  function (url) {
    console.error('Error al cargar recurso: ' + url);
  }
);

let camera, scene, renderer, stats, object, loader, controls;
let mixer;
let sceneContainer;

// Altura de la vista en VR (sobre el piso del modelo) y punto de aparición
let modelEyeHeight = 0.26;
let modelFloorHeight = 0;
let spawnOffset = new THREE.Vector3(0, 0, 0);

const clock = new THREE.Clock();

init();

function init() {
  const container = document.createElement('div');
  document.body.appendChild(container);

  camera = new THREE.PerspectiveCamera(
    45,
    window.innerWidth / window.innerHeight,
    1,
    2000
  );
  camera.position.set(15, 20, 25);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa0a0a0);
  scene.fog = new THREE.Fog(0xa0a0a0, 200, 1000);

  sceneContainer = new THREE.Group();
  sceneContainer.name = 'SceneContainer';
  scene.add(sceneContainer);

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 5);
  hemiLight.position.set(0, 200, 0);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 5);
  dirLight.position.set(0, 200, 100);
  dirLight.castShadow = true;
  dirLight.shadow.camera.top = 180;
  dirLight.shadow.camera.bottom = -100;
  dirLight.shadow.camera.left = -120;
  dirLight.shadow.camera.right = 120;
  scene.add(dirLight);

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2000, 2000),
    new THREE.MeshPhongMaterial({ color: 0x999999, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  sceneContainer.add(mesh);

  const grid = new THREE.GridHelper(2000, 20, 0x000000, 0x000000);
  grid.material.opacity = 0.2;
  grid.material.transparent = true;
  sceneContainer.add(grid);

  loader = new FBXLoader(manager);
  const fbxPath = './models/fbx/';
  const texturePath = './models/fbx/casa_final_2/';
  loader.setPath(fbxPath);
  loader.resourcePath = texturePath;

  console.log('Configurando rutas de carga:');
  console.log('  FBX Path:', fbxPath);
  console.log('  Texture Path:', texturePath);
  console.log('  URL base:', window.location.href);

  const textureLoader = new THREE.TextureLoader(manager);
  textureLoader.setPath(texturePath);

  loadAsset('casa_final_2', textureLoader);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setAnimationLoop(animate);
  renderer.shadowMap.enabled = true;
  container.appendChild(renderer.domElement);

  renderer.xr.enabled = true;
  const vrButton = VRButton.createButton(renderer);
  document.body.appendChild(vrButton);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 5, 0);
  controls.update();

  let savedCameraPosition = new THREE.Vector3();
  let savedControlsTarget = new THREE.Vector3();
  let savedSceneContainerPosition = new THREE.Vector3();

  renderer.xr.addEventListener('sessionstart', () => {
    savedCameraPosition.copy(camera.position);
    savedControlsTarget.copy(controls.target);
    savedSceneContainerPosition.copy(sceneContainer.position);

    controls.enabled = false;

    sceneContainer.position.set(
      -spawnOffset.x,
      -modelEyeHeight,
      -spawnOffset.z
    );

    console.log(
      'VR iniciado - sceneContainer:',
      sceneContainer.position.x,
      sceneContainer.position.y,
      sceneContainer.position.z,
      'eyeHeight:',
      modelEyeHeight
    );
  });

  renderer.xr.addEventListener('sessionend', () => {
    sceneContainer.position.copy(savedSceneContainerPosition);
    camera.position.copy(savedCameraPosition);
    controls.target.copy(savedControlsTarget);
    controls.update();
    controls.enabled = true;

    console.log('VR finalizado - escena y cámara restauradas');
  });

  window.addEventListener('resize', onWindowResize);

  stats = new Stats();
  container.appendChild(stats.dom);
}

function loadAsset(asset, textureLoader) {
  loader.load(
    asset + '.fbx',
    function (group) {
      if (object) {
        object.traverse(function (child) {
          if (child.isSkinnedMesh) {
            child.skeleton.dispose();
          }

          if (child.material) {
            const materials = Array.isArray(child.material)
              ? child.material
              : [child.material];
            materials.forEach((material) => {
              if (material.map) material.map.dispose();
              material.dispose();
            });
          }

          if (child.geometry) child.geometry.dispose();
        });

        scene.remove(object);
      }

      object = group;

      if (object.animations && object.animations.length) {
        mixer = new THREE.AnimationMixer(object);
        const action = mixer.clipAction(object.animations[0]);
        action.play();
      } else {
        mixer = null;
      }

      const manualTextureLoader =
        textureLoader || new THREE.TextureLoader(manager);
      manualTextureLoader.setPath('./models/fbx/casa_final_2/');

      function getTextureFileName(path) {
        if (!path) return null;
        const parts = path.split(/[/\\]/);
        return parts[parts.length - 1];
      }

      function loadTextureFromFolder(
        fileName,
        material,
        property = 'map'
      ) {
        if (!fileName) return;

        const cleanFileName = getTextureFileName(fileName);
        if (!cleanFileName) return;

        try {
          manualTextureLoader.load(
            cleanFileName,
            function (texture) {
              texture.wrapS = THREE.RepeatWrapping;
              texture.wrapT = THREE.RepeatWrapping;
              texture.flipY = false;

              if (property === 'map') {
                material.map = texture;
              } else if (property === 'normalMap') {
                material.normalMap = texture;
              }

              material.needsUpdate = true;
              console.log(
                'Textura cargada:',
                cleanFileName,
                'para material:',
                material.name
              );
            },
            undefined,
            function (error) {
              console.warn(
                'No se pudo cargar la textura:',
                cleanFileName,
                error
              );
            }
          );
        } catch (e) {
          console.warn(
            'Error al intentar cargar textura:',
            cleanFileName,
            e
          );
        }
      }

      object.traverse(function (child) {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;

          if (child.material) {
            const materials = Array.isArray(child.material)
              ? child.material
              : [child.material];

            materials.forEach((material) => {
              if (!material) return;

              if (material.map) {
                if (
                  !material.map.image ||
                  material.map.image.width === 0
                ) {
                  const textureName =
                    material.map.name ||
                    material.map.sourceFile ||
                    '';
                  if (textureName) {
                    loadTextureFromFolder(
                      textureName,
                      material,
                      'map'
                    );
                  }
                } else {
                  material.map.wrapS = THREE.RepeatWrapping;
                  material.map.wrapT = THREE.RepeatWrapping;
                  material.map.needsUpdate = true;
                }
              } else {
                const materialName = (material.name || '').toLowerCase();
                const meshName = (child.name || '').toLowerCase();

                let textureToTry = null;

                if (
                  meshName.includes('wall') ||
                  meshName.includes('pared') ||
                  materialName.includes('wall') ||
                  materialName.includes('pared')
                ) {
                  textureToTry = 'Material_1.jpg';
                } else if (
                  meshName.includes('door') ||
                  meshName.includes('puerta') ||
                  materialName.includes('door') ||
                  materialName.includes('puerta')
                ) {
                  textureToTry = 'wood.jpg';
                } else if (
                  meshName.includes('floor') ||
                  meshName.includes('piso') ||
                  materialName.includes('floor') ||
                  materialName.includes('piso')
                ) {
                  textureToTry = 'Material_5.jpg';
                } else {
                  textureToTry = 'DefaultMaterial.jpg';
                }

                if (textureToTry) {
                  manualTextureLoader.load(
                    textureToTry,
                    function (texture) {
                      texture.wrapS = THREE.RepeatWrapping;
                      texture.wrapT = THREE.RepeatWrapping;
                      texture.flipY = false;
                      material.map = texture;
                      material.needsUpdate = true;
                      console.log(
                        'Textura aplicada:',
                        textureToTry,
                        'a material:',
                        material.name,
                        'mesh:',
                        child.name
                      );
                    },
                    undefined,
                    function () {
                      if (textureToTry !== 'DefaultMaterial.jpg') {
                        manualTextureLoader.load(
                          'DefaultMaterial.jpg',
                          function (texture) {
                            texture.wrapS = THREE.RepeatWrapping;
                            texture.wrapT = THREE.RepeatWrapping;
                            texture.flipY = false;
                            material.map = texture;
                            material.needsUpdate = true;
                            console.log(
                              'Textura por defecto aplicada a material:',
                              material.name
                            );
                          }
                        );
                      }
                    }
                  );
                }
              }

              material.needsUpdate = true;
            });
          }
        }
      });

      sceneContainer.add(object);

      setTimeout(function () {
        console.log('Verificando texturas después de la carga...');
        let texturesFixed = 0;
        object.traverse(function (child) {
          if (child.isMesh && child.material) {
            const materials = Array.isArray(child.material)
              ? child.material
              : [child.material];
            materials.forEach((material) => {
              if (material) {
                if (material.map) {
                  if (
                    !material.map.image ||
                    material.map.image.width === 0
                  ) {
                    const textureName =
                      material.map.name ||
                      material.map.sourceFile ||
                      '';
                    console.log(
                      'Textura no cargada encontrada:',
                      textureName,
                      'para material:',
                      material.name
                    );
                    if (textureName) {
                      loadTextureFromFolder(
                        textureName,
                        material,
                        'map'
                      );
                      texturesFixed++;
                    }
                  } else {
                    console.log(
                      'Textura OK:',
                      material.map.name || 'sin nombre',
                      'para material:',
                      material.name
                    );
                  }
                } else {
                  console.log(
                    'Material sin textura:',
                    material.name,
                    'mesh:',
                    child.name
                  );
                }
              }
            });
          }
        });
        console.log('Texturas corregidas:', texturesFixed);
      }, 1000);

      const box = new THREE.Box3().setFromObject(object);
      const min = box.min;
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());

      modelFloorHeight = min.y;

      const yOffset = -min.y;
      object.position.y = yOffset;

      object.position.x = -center.x;
      object.position.z = -center.z;

      box.setFromObject(object);
      const newCenter = box.getCenter(new THREE.Vector3());
      const newSize = box.getSize(new THREE.Vector3());

      // Un poco más arriba: base + 30 cm extra
      modelEyeHeight = Math.max(newSize.y * 0.25, 0.26) + 0.3;

      spawnOffset.set(0, 0, newSize.z * 0.25);

      console.log(
        'Modelo cargado - Piso en Y=0, eyeHeight:',
        modelEyeHeight,
        'spawnOffset:',
        spawnOffset.x,
        spawnOffset.y,
        spawnOffset.z,
        'newCenter:',
        newCenter.x,
        newCenter.y,
        newCenter.z
      );

      const cameraDistance = Math.max(
        newSize.x,
        newSize.z,
        newSize.y
      ) * 1.8;
      const cameraHeight = newCenter.y + newSize.y * 1.2;

      camera.position.set(
        newCenter.x + cameraDistance * 0.5,
        cameraHeight,
        newCenter.z + cameraDistance * 0.8
      );

      controls.target.set(
        newCenter.x,
        newCenter.y + newSize.y * 0.1,
        newCenter.z
      );
      controls.update();
    },
    function (progress) {
      if (progress.lengthComputable) {
        const percentComplete =
          (progress.loaded / progress.total) * 100;
        console.log(
          'Cargando modelo: ' + Math.round(percentComplete) + '%'
        );
      }
    },
    function (error) {
      console.error('Error al cargar el modelo FBX:', error);
      console.error('Ruta intentada:', loader.path + 'casa_final_2.fbx');
      console.error(
        'Verifica que el archivo existe en: models/fbx/casa_final_2.fbx'
      );
      alert(
        'Error al cargar el modelo 3D. Por favor, verifica la consola para más detalles.'
      );
    }
  );
}

function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();

  renderer.setSize(window.innerWidth, window.innerHeight);
}

function animate() {
  const delta = clock.getDelta();

  if (mixer) mixer.update(delta);

  renderer.render(scene, camera);

  stats.update();
}
