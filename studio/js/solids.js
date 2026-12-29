"use strict";
// Instanced site, arrow and bond meshes following Vista's viewer and GLC Visual.
// Coordinates are in the orthographic camera frame, in CSS pixels. Only the
// annotations live on the 2D overlay. Picking intersects the actual solids.
function latticeSolids(canvas) {
  const T=StudioThree;
  const gl=canvas.getContext('webgl2',{antialias:true,alpha:false});
  const renderer=gl?new T.WebGLRenderer({canvas,context:gl,antialias:true}):null;
  const raster=gl?null:softwareDepth(canvas);
  const scene=new T.Scene(), camera=new T.OrthographicCamera(),ray=new T.Raycaster();
  scene.background=new T.Color(0xffffff);
  const key=new T.DirectionalLight(0xffffff,2.35);
  key.position.set(-.72,.52,1);
  const rim=new T.DirectionalLight(0xf4f4f4,1.35);
  rim.position.set(1,.3,-.6);
  scene.add(new T.HemisphereLight(0xffffff,0xcfcfcf,1.12),key,rim);

  // Fade the lit surface towards the background, keeping opaque depth and
  // picking consistent even when many copies overlap along the line of sight.
  function material(specular,shininess) {
    const mat=new T.MeshPhongMaterial({specular,shininess});
    mat.onBeforeCompile=shader=>{
      shader.vertexShader='attribute float cellFade; varying float fade;\n'+shader.vertexShader
        .replace('#include <begin_vertex>','#include <begin_vertex>\nfade = cellFade;');
      shader.fragmentShader='varying float fade;\n'+shader.fragmentShader
        .replace('#include <colorspace_fragment>','#include <colorspace_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.), fade);');
    };
    return mat;
  }
  const ceramic=material(0x969696,46),metal=material(0x818181,23);
  const shapes={
    atom:[new T.SphereGeometry(1,gl?40:24,gl?28:16),ceramic],
    rod:[new T.CylinderGeometry(1,1,1,28),metal],
    head:[new T.ConeGeometry(1,1,48),metal],
    rim:[new T.TorusGeometry(1,.05,8,48),metal]
  };
  const pools={},matrix=new T.Matrix4(),q=new T.Quaternion(),up=new T.Vector3(0,1,0);
  const point=new T.Vector3(),size=new T.Vector3(),dir=new T.Vector3(),tint=new T.Color();
  let w,h,depth;
  function begin(width,height) {
    w=width;h=height;depth=Math.max(w,h);
    for (const mesh of Object.values(pools)) mesh.count=0;
  }
  function instance(kind,color,target) {
    let mesh=pools[kind];
    if (!mesh||mesh.count===mesh.instanceMatrix.count) {
      const next=new T.InstancedMesh(...shapes[kind],mesh?mesh.count*2:128);
      const fades=new T.InstancedBufferAttribute(new Float32Array(next.count),1);
      next.count=mesh?.count||0;
      next.userData.targets=mesh?.userData.targets||[];
      if (mesh) {
        fades.array.set(mesh.geometry.attributes.cellFade.array);
        next.instanceMatrix.array.set(mesh.instanceMatrix.array);
        next.setColorAt(0,tint);
        next.instanceColor.array.set(mesh.instanceColor.array);
        scene.remove(mesh);mesh.dispose();mesh.geometry.dispose();
      }
      next.geometry.setAttribute('cellFade',fades);
      scene.add(next);
      mesh=pools[kind]=next;
    }
    const i=mesh.count++;
    mesh.setMatrixAt(i,matrix.compose(point,q,size));
    mesh.setColorAt(i,tint.set(color));
    mesh.geometry.attributes.cellFade.setX(i,target?.fade||0);
    mesh.userData.targets[i]=target;
    depth=Math.max(depth,Math.abs(point.z)+Math.max(size.x,size.y));
  }
  function atom([x,y,z],r,color,focus,target) {
    point.set(x,h-y,z);q.identity();size.setScalar(r);
    instance('atom',color,target);
    if (focus) {
      size.setScalar(r+3);
      instance('rim','#b52020',target);
    }
  }
  function cylinder(a,b,r,color,target,cone=false) {
    dir.set(b[0]-a[0],a[1]-b[1],b[2]-a[2]);
    const len=dir.length();
    if (len<1e-7) return;
    point.set((a[0]+b[0])/2,h-(a[1]+b[1])/2,(a[2]+b[2])/2);
    size.set(r,len,r);
    q.setFromUnitVectors(up,dir.normalize());
    instance(cone?'head':'rod',color,target);
  }
  function present() {
    const meshes=Object.values(pools);
    for(const mesh of meshes) {
      mesh.userData.targets.length=mesh.count;
      mesh.instanceMatrix.needsUpdate=true;
      mesh.instanceColor.needsUpdate=true;
      mesh.geometry.attributes.cellFade.needsUpdate=true;
      mesh.computeBoundingSphere();
    }
    camera.position.z=depth*2;
    Object.assign(camera,{left:0,right:w,top:h,bottom:0,near:.01,far:depth*4});
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const dpi=Math.min(2,Math.max(devicePixelRatio||1,1.5),4096/Math.max(w,h));
    if (renderer) {
      if (canvas.width!==Math.floor(w*dpi)||canvas.height!==Math.floor(h*dpi)) {
        renderer.setSize(Math.floor(w*dpi),Math.floor(h*dpi),false);
      }
      renderer.render(scene,camera);
    } else raster(meshes,w,h,dpi);
  }
  function hit([x,y]) {
    if(!w||!h) return;
    ray.setFromCamera(new T.Vector2(2*x/w-1,1-2*y/h),camera);
    for(const {object,instanceId} of ray.intersectObjects(scene.children,false)) {
      const item=object.userData.targets[instanceId];
      if (item) return item;
    }
  }
  return {begin,cylinder,atom,present,hit};
}

// A small depth-buffered triangle rasterizer keeps the same meshes and
// ray-picking in browsers where hardware acceleration is switched off.
function softwareDepth(canvas) {
  const ctx=canvas.getContext('2d'),T=StudioThree;
  const mat=new T.Matrix4(),normal=new T.Matrix3(),p=new T.Vector3(),color=new T.Color();
  let frame,depth;
  return (meshes,w,h,dpi)=>{
    const width=Math.floor(w*dpi),height=Math.floor(h*dpi);
    if(!frame||width!==canvas.width||height!==canvas.height) {
      canvas.width=width;canvas.height=height;
      frame=ctx.createImageData(width,height);depth=new Float32Array(width*height);
    }
    const rgba=frame.data;
    rgba.fill(255);depth.fill(-Infinity);
    for(const mesh of meshes) {
      const {attributes,index}=mesh.geometry;
      const pos=attributes.position,normals=attributes.normal;
      const data=new Float32Array(pos.count*5);
      for(let i=0;i<mesh.count;i++) {
        mesh.getMatrixAt(i,mat);normal.getNormalMatrix(mat);
        mesh.getColorAt(i,color);color.convertLinearToSRGB();
        const fade=attributes.cellFade.getX(i);
        for(let j=0;j<pos.count;j++) {
          const k=j*5;
          p.fromBufferAttribute(pos,j).applyMatrix4(mat);
          data[k]=p.x*dpi-.5;data[k+1]=(h-p.y)*dpi-.5;data[k+2]=p.z;
          p.fromBufferAttribute(normals,j).applyNormalMatrix(normal);
          data[k+3]=.52+.55*Math.max(0,-.36*p.x+.54*p.y+.76*p.z)+.13*p.y;
          data[k+4]=125*Math.pow(Math.max(0,-.19*p.x+.29*p.y+.938*p.z),32);
        }
        for(let j=0;j<index.count;j+=3) {
          const a=5*index.array[j],b=5*index.array[j+1],c=5*index.array[j+2];
          const x=data[a],y=data[a+1],u=data[b]-x,v=data[b+1]-y,s=data[c]-x,t=data[c+1]-y;
          const det=u*t-v*s;
          if(det>=-1e-8) continue;
          const x0=Math.max(0,Math.ceil(x+Math.min(0,u,s))),x1=Math.min(width-1,x+Math.max(0,u,s));
          const y0=Math.max(0,Math.ceil(y+Math.min(0,v,t))),y1=Math.min(height-1,y+Math.max(0,v,t));
          for(let row=y0;row<=y1;row++) for(let col=x0;col<=x1;col++) {
            const B=((col-x)*t-(row-y)*s)/det,C=((row-y)*u-(col-x)*v)/det,A=1-B-C;
            if(A<0||B<0||C<0) continue;
            const z=A*data[a+2]+B*data[b+2]+C*data[c+2],k=row*width+col;
            if(z<depth[k]) continue;
            depth[k]=z;
            const light=255*(A*data[a+3]+B*data[b+3]+C*data[c+3]),gloss=A*data[a+4]+B*data[b+4]+C*data[c+4];
            const intensity=light*(1-fade),shine=gloss*(1-fade)+255*fade;
            rgba[4*k]=color.r*intensity+shine;rgba[4*k+1]=color.g*intensity+shine;rgba[4*k+2]=color.b*intensity+shine;
          }
        }
      }
    }
    ctx.putImageData(frame,0,0);
  };
}
