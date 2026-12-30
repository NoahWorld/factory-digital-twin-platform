import * as T from "three";

// Estimate local creases from opposed depth samples. Pairs cancel the slope
// on broad flat panels. Discard large depth jumps and keep canvas alpha.
export function createContactPass(renderer:T.WebGLRenderer){
  if(!renderer.extensions.has("EXT_color_buffer_float"))return;
  const gl=renderer.getContext() as WebGL2RenderingContext;
  const samples=gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES) as Int32Array;
  const depth=new T.DepthTexture(1,1,T.UnsignedIntType);
  const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthTexture:depth,
    samples:Array.from(samples).filter(n=>n<=4).at(-1)??0});
  const size=new T.Vector2();
  const quad=new T.PlaneGeometry(2,2);
  const shader=new T.ShaderMaterial({
    depthWrite:false,depthTest:false,
    uniforms:{beauty:{value:target.texture},zMap:{value:depth},clipPlanes:{value:new T.Vector2()},
      pixel:{value:new T.Vector2()}},
    vertexShader:`varying vec2 vUv;
    void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`varying vec2 vUv;
    uniform sampler2D beauty,zMap;
    uniform vec2 pixel,clipPlanes;
    float eye(vec2 at){
      float z=texture2D(zMap,at).r;
      return clipPlanes.x / (1.-z*(1.-clipPlanes.x/clipPlanes.y));
    }
    float crease(vec2 direction,float d,float r) {
      float a=(d-eye(vUv+direction*pixel*r))/d;
      float b=(d-eye(vUv-direction*pixel*r))/d;
      float range=r*pixel.y*.68;
      vec2 slope=clamp(vec2(a,b)/range,-1.,1.);
      return max(0.,slope.x+slope.y)*.5*(1.-smoothstep(.04,.18,max(abs(a),abs(b))));
    }
    void main(){
      vec4 c=texture2D(beauty,vUv);
      if(c.a<.0001){gl_FragColor=vec4(0.);return;}
      float d=eye(vUv), ao=0.;
      if(d<clipPlanes.y*.99){
        float radius=clamp(.005/pixel.y,2.,9.);
        for(int i=0;i<4;i++){
          float a=float(i)*.785398;
          vec2 v=vec2(cos(a),sin(a));
          ao+=crease(v,d,radius)+.65*crease(v,d,radius*2.25);
        }
      }
      gl_FragColor=vec4(c.rgb/c.a*(1.-min(.54,ao*.17)),c.a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb*=c.a;
    }`,
  });
  const screen=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const mesh=new T.Mesh(quad,shader);
  mesh.frustumCulled=false;
  screen.add(mesh);
  return {
    render(scene:T.Scene,view:T.PerspectiveCamera) {
      renderer.getDrawingBufferSize(size);
      const scale=Math.min(1,Math.sqrt(1900000/(size.x*size.y)));
      target.setSize(Math.max(1,Math.round(size.x*scale)),Math.max(1,Math.round(size.y*scale)));
      shader.uniforms.pixel.value.set(1/target.width,1/target.height);
      shader.uniforms.clipPlanes.value.set(view.near,view.far);
      renderer.setRenderTarget(target);
      try{renderer.render(scene,view);}finally{renderer.setRenderTarget(null);}
      const {calls,triangles}=renderer.info.render;
      renderer.render(screen,camera);
      renderer.info.render.calls+=calls;
      renderer.info.render.triangles+=triangles;
    },
    dispose(){target.dispose();shader.dispose();quad.dispose();},
  };
}
