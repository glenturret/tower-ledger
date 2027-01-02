// One reusable GPU surface. Copy each frame into the viewer before drawing its touch targets.
window.renderSteel = (()=>{
  const T=window.THREE;
  let renderer, scene, camera, sun, tower, current, failed=!T;
  function init(){
    renderer=new T.WebGLRenderer({antialias:true,alpha:true});
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFSoftShadowMap;
    scene=new T.Scene();
    camera=new T.PerspectiveCamera(30,1,.5,1600);
    sun=new T.DirectionalLight(0xfff4dc,2.45);
    sun.position.set(-64,148,51);
    sun.target.position.y=42;
    sun.castShadow=true;
    Object.assign(sun.shadow.camera,{left:-60,right:60,bottom:-64,top:64,near:1,far:240});
    const shadowSize=window.innerWidth<600?1024:2048;
    sun.shadow.mapSize.set(shadowSize,shadowSize);
    sun.shadow.normalBias=.055;
    sun.shadow.bias=-.00015;
    scene.add(sun,sun.target,new T.HemisphereLight(0xe5f2ff,0x968677,1.65));
    const floor=new T.Mesh(new T.PlaneGeometry(400,400),new T.ShadowMaterial({opacity:.46,color:0x111c28}));
    // Fade distant shadows into the foothills.
    floor.material.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec2 distanceFromBase;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n distanceFromBase = position.xy;');
      shader.fragmentShader='varying vec2 distanceFromBase;\n'+shader.fragmentShader.replace(
        '#include <tonemapping_fragment>', 'gl_FragColor.a *= 1.0 - smoothstep(15., 28., length(distanceFromBase));\n#include <tonemapping_fragment>');
    };
    floor.rotation.x=-Math.PI/2;
    floor.receiveShadow=true;
    scene.add(floor);
  }
  const vec=p=>new T.Vector3(...p);
  function build(parts){
    if(tower){
      scene.remove(tower);
      tower.children.forEach(m=>{m.geometry.dispose();m.material.dispose();m.dispose?.()});
    }
    tower=new T.Group();
    scene.add(tower);
    const steel=new T.MeshStandardMaterial({metalness:.18,roughness:.56});
    const porcelain=new T.MeshPhysicalMaterial({clearcoat:.8,clearcoatRoughness:.2,roughness:.32,metalness:0,side:T.DoubleSide});
    const groups=new Map();
    const axis=vec([0,1,0]);
    function sectionBasis(dir,out){
      // out: one face normal, or the two normals that meet at a tower leg.
      let x,z;
      if(Array.isArray(out?.[0])){x=vec(out[0]).negate();z=vec(out[1]).negate();}
      else{z=vec(out||[0,0,1]).negate();x=new T.Vector3().crossVectors(dir,z);if(x.lengthSq()<1e-6)x.set(1,0,0);}
      x.addScaledVector(dir,-x.dot(dir)).normalize();
      z.addScaledVector(dir,-z.dot(dir)).addScaledVector(x,-z.dot(x));
      if(z.lengthSq()<1e-6)z.crossVectors(x,dir);
      z.normalize();
      // Keep the basis right-handed; an L section is symmetric, so the flanges can swap.
      if(new T.Vector3().crossVectors(x,dir).dot(z)<0)[x,z]=[z,x];
      return {x,z,q:new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,dir,z))};
    }
    function piece(type,pos,q,w,h,d,color){
      if(!groups.has(type))groups.set(type,[]);
      groups.get(type).push([new T.Matrix4().compose(pos,q,vec([w,h,d])),new T.Color(color)]);
    }
    const verts=[],colors=[];
    for(const {points,width,color,disc,text,shape,out,pitch,kind} of parts){
      if(text)continue;
      if(!width&&!disc){
        for(let i=2;i<points.length;i++){
          verts.push(...points[0],...points[i-1],...points[i]);
          const c=new T.Color(color);
          for(let j=0;j<3;j++)colors.push(c.r,c.g,c.b);
        }
        continue;
      }
      const a=vec(points[0]),b=vec(points[1]),v=b.clone().sub(a),len=v.length();
      if(!len)continue;
      const q=new T.Quaternion().setFromUnitVectors(axis,v.normalize());
      const center=a.clone().lerp(b,.5);
      const offset=(x,y,z)=>vec([x,y,z]).applyQuaternion(q).add(center);
      if(disc){
        // +Y runs from the tower to the conductor, so the cap comes first and the shed opens forward.
        const h=pitch||.58*disc;
        if(kind==='rib')piece('rib',center,q,disc,h,disc,color[1]);
        else{
          piece('shed',center,q,disc,h,disc,color[1]);
          piece('cap',center,q,disc,h,disc,0x8b9497);
        }
      }else if(shape==='angle'){
        // L section: both flanges run inward from the heel, flat against the face it bolts to.
        const heel=sectionBasis(v,out),w=width,t=Math.max(.035,width*.13);
        const at=(x,z)=>center.clone().addScaledVector(heel.x,x).addScaledVector(heel.z,z);
        piece('angle',at(w/2,t/2),heel.q,w,len,t,color[1]);
        piece('angle',at(t/2,w/2),heel.q,t,len,w,color[1]);
      }else piece('rod',center,q,width,len,width,color[1]);
    }
    const turn=points=>new T.LatheGeometry(points.map(([x,y])=>new T.Vector2(x,y)),18);
    const profiles={
      angle:()=>new T.BoxGeometry(),
      rod:()=>new T.CylinderGeometry(.5,.5,1,10),
      // 250mm class suspension disc: metal cap, domed shed, ribbed underside.
      cap:()=>turn([[0,-.5],[.2,-.5],[.3,-.42],[.35,-.12],[.38,.02]]),
      shed:()=>turn([[.33,-.1],[.55,-.03],[.82,.08],[.97,.2],[1,.27],[.94,.3],[.8,.2],[.72,.3],[.6,.18],[.5,.28],[.36,.16],[.1,.2]]),
      rib:()=>turn([[.42,-.5],[.45,-.16],[.95,.02],[1,.08],[.95,.13],[.45,.2],[.42,.5]])
    };
    for(const [type,items] of groups){
      const mesh=new T.InstancedMesh(profiles[type](),['shed','rib'].includes(type)?porcelain:steel,items.length);
      items.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color)});
      mesh.castShadow=mesh.receiveShadow=true;
      tower.add(mesh);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(verts,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    const plates=new T.Mesh(geometry,new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true}));
    plates.castShadow=plates.receiveShadow=true;
    tower.add(plates);
    current=parts;
  }
  return (ctx,parts,view,scale,w,h)=>{
    if(failed)return false;
    try{
      if(!renderer)init();
      if(renderer.getContext().isContextLost())return false;
      if(current!==parts)build(parts);
      const {width,height}=ctx.canvas;
      if(renderer.domElement.width!==width||renderer.domElement.height!==height)renderer.setSize(width,height,false);
      const yaw=view.yaw*Math.PI/180,pitch=view.pitch*Math.PI/180;
      camera.position.setFromSphericalCoords(260,Math.PI/2-pitch,-yaw);
      camera.position.y+=50;
      camera.lookAt(0,50,0);
      camera.fov=2*Math.atan(h/(520*scale))*180/Math.PI;
      camera.setViewOffset(w,h,-view.panX*w,(.01-view.panY)*h,w,h);
      renderer.render(scene,camera);
      ctx.drawImage(renderer.domElement,0,0,w,h);
      return true;
    }catch(error){
      console.warn('3D 호환 모드',error);
      failed=true;
      return false;
    }
  };
})();
