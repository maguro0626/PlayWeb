/* r185 • Single renderer per game. The offscreen buffer is only a post-process
   input; lighting, depth and shadows are evaluated on the original meshes. */
(function () {
  'use strict';
  let boot;
  window.PWLoadThree = () => boot ||= import('./lib/three185/three.module.min.js')
    .then(T => (window.THREE = T));

  window.PWRender = function (renderer, economy) {
    // The hall passes its own quality selection. Standalone games should
    // avoid the large HDR buffer on software GL and memory-limited devices.
    if(economy===undefined){
      const gl=renderer.getContext();
      const ext=gl.getExtension('WEBGL_debug_renderer_info');
      const software=ext&&/swiftshader|llvmpipe|software/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
      const limited=navigator.maxTouchPoints>0 && (navigator.deviceMemory||8)<=4;
      economy=software||limited;
      if(economy)renderer.setPixelRatio(Math.min(renderer.getPixelRatio(),software?1:1.25));
    }
    const T = window.THREE;
    const stats = { revision: T.REVISION, level: economy?1:0, fps: 0, calls: 0, triangles: 0, history: [] };
    window.PWRenderStats = stats;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.info.autoReset = false;
    let buffer;
    const post = new T.Scene();
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const material = new T.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { frame: { value:null } },
      vertexShader: 'varying vec2 tex; void main(){tex=uv; gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `
        uniform sampler2D frame;
        varying vec2 tex;
        void main() {
          vec3 c=texture2D(frame,tex).rgb;
          vec3 glow=textureLod(frame,tex,2.5).rgb*.6+textureLod(frame,tex,4.).rgb*.4;
          gl_FragColor=vec4(c+max(glow-.52,vec3(0.))*.23,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    post.add(new T.Mesh(new T.PlaneGeometry(2,2), material));
    const size = new T.Vector2();
    let since, frames = 0;
    function reset() { since = undefined; frames = 0; }
    document.addEventListener('visibilitychange', reset);
    function render(scene, view) {
      if(window.PWStage && !PWStage.stages.has(scene)){
        const id=location.pathname.split("/").pop().split(".")[0];
        if(["shogi","snake","slot","majosaba_slot"].includes(id))PWStage.setup(T,renderer,scene,id);
      }
      const now = performance.now();
      if (since === undefined) since = now;
      else frames++;
      const elapsed = now - since;
      if (elapsed >= 2400 && !document.hidden) {
        stats.fps = 1000 * frames / elapsed;
        stats.history.push({ level: stats.level, fps: stats.fps, calls: stats.calls, dpr: renderer.getPixelRatio() });
        if (stats.history.length > 12) stats.history.shift();
        if (stats.fps < 24 && stats.level < 3) {
          stats.level++;
          if (stats.level === 1 && buffer) { buffer.dispose(); buffer = material.uniforms.frame.value = null; }
          if (stats.level === 2) renderer.setPixelRatio(Math.max(.76, renderer.getPixelRatio() * .75));
          if (stats.level === 3) renderer.shadowMap.enabled = false;
        }
        since = now; frames = 0;
      }
      renderer.info.reset();
      if (stats.level === 0 && renderer.extensions.has('EXT_color_buffer_float')) {
        renderer.getDrawingBufferSize(size);
        if (!buffer) {
          buffer = new T.WebGLRenderTarget(size.x, size.y, {
            type:T.HalfFloatType, minFilter:T.LinearMipmapLinearFilter, generateMipmaps:true
          });
          material.uniforms.frame.value = buffer.texture;
        }
        buffer.setSize(size.x, size.y);
        renderer.setRenderTarget(buffer);
        renderer.render(scene, view);
        renderer.setRenderTarget(null);
        renderer.render(post, camera);
      } else renderer.render(scene, view);
      stats.calls = renderer.info.render.calls;
      stats.triangles = renderer.info.render.triangles;
      stats.dpr = renderer.getPixelRatio();
    }
    function lightCabinet(scene) {
      // r185 lights use physical units. Keep label and LCD colours untonemapped.
      const key = scene.children.find(m => m.isDirectionalLight);
      key.position.normalize().multiplyScalar(1100);
      key.castShadow = true;
      Object.assign(key.shadow.camera, {left:-680,right:680,top:680,bottom:-680,near:20,far:2400});
      key.shadow.camera.updateProjectionMatrix();
      key.shadow.normalBias = 1.6;
      key.shadow.mapSize.set(512,512);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFShadowMap;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;
      scene.traverse(m => {
        if (m.isDirectionalLight || m.isHemisphereLight) m.intensity *= 2.6;
        if (!m.isMesh || !m.material) return;
        if (m.material.isMeshBasicMaterial) m.material.toneMapped = false;
        if (m.material.isMeshStandardMaterial && !m.material.transparent) {
          m.receiveShadow = true;
          m.castShadow = ['LatheGeometry','SphereGeometry','TorusGeometry'].includes(m.geometry.type);
        }
      });
    }
    // Marquee lamps use two draws regardless of bulb count. Move the light
    // around the bezel only while a reel can be stopped. No new event timers.
    function marquee(parent,positions,tint) {
      const socket = new T.InstancedMesh(new T.TorusGeometry(1,.24,6,16),
        new T.MeshStandardMaterial({color:0xffc56b,metalness:.74,roughness:.28}),positions.length);
      const bulb = new T.InstancedMesh(new T.SphereGeometry(.86,10,8),
        new T.MeshStandardMaterial({color:0xffffff,roughness:.26}),positions.length);
      const mat = new T.Matrix4();
      positions.forEach(([x,y,z,r],i)=>{
        socket.setMatrixAt(i,mat.makeScale(r,r,r).setPosition(x,y,z));
        bulb.setMatrixAt(i,mat.makeScale(r,r,r*.85).setPosition(x,y,z));
      });
      parent.add(socket,bulb);
      const cool=new T.Color(tint).multiplyScalar(.74);
      const warm=new T.Color(0xffb152).multiplyScalar(1.7);
      const bright=new T.Color(0xffeb9d).multiplyScalar(4);
      const still=matchMedia('(prefers-reduced-motion: reduce)');
      let prev;
      function sync(now,enabled){
        const phase=enabled&&!still.matches?Math.floor(now/145)%6:-1;
        if(phase===prev)return;
        prev=phase;
        for(let i=0;i<positions.length;i++){
          bulb.setColorAt(i,phase===i%6?bright:i%2===0?warm:cool);
        }
        bulb.instanceColor.needsUpdate=true;
      }
      sync(0,false);
      return sync;
    }
    return { render, reset, stats, lightCabinet, marquee };
  };
})();
