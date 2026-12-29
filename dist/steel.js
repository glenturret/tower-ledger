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
    const steel=new T.MeshStandardMaterial({metalness:.35,roughness:.38});
    const glass=new T.MeshPhysicalMaterial({clearcoat:1,clearcoatRoughness:.18,roughness:.23,metalness:.05});
    const groups=new Map();
    const axis=vec([0,1,0]);
    function piece(type,pos,q,w,h,d,color){
      if(!groups.has(type))groups.set(type,[]);
      groups.get(type).push([new T.Matrix4().compose(pos,q,vec([w,h,d])),new T.Color(color)]);
    }
    const verts=[],colors=[];
    for(const {points,width,color,disc,text,shape} of parts){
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
        piece('bell',center,q,disc,.29*disc,disc,color[1]);
        piece('rim',center,q,disc,.065*disc,disc,color[2]);
        piece('rod',offset(0,.19*disc,0),q,.51*disc,.31*disc,.51*disc,0x74828a);
      }else if(shape==='round'||width<.24||width>1||color[1]==='#637c8a'){
        piece('rod',center,q,width,len,width,color[1]);
      }else{
        const c=color[1]==='#60798a'?0x9da7ac:color[1];
        const w=width*.95,t=w*.2;
        piece('angle',offset(0,0,-(w-t)/2),q,w,len,t,c);
        piece('angle',offset(-(w-t)/2,0,0),q,t,len,w,c);
        if(width>=.42&&len>3){
          for(const sign of [-1,1]){
            const p=offset(0,sign*(len/2-w*.55),0);
            piece('bolt',p,q,w*.55,w*.35,w*.55,0x6e777d);
          }
        }
      }
    }
    const profiles={
      angle:()=>new T.BoxGeometry(),bolt:()=>new T.CylinderGeometry(.5,.5,.75,6),
      rod:()=>new T.CylinderGeometry(.5,.5,1,8),
      bell:()=>new T.CylinderGeometry(.44,1,1,16),
      rim:()=>new T.CylinderGeometry(1,1,1,16)
    };
    for(const [type,items] of groups){
      const mesh=new T.InstancedMesh(profiles[type](),['rim','bell'].includes(type)?glass:steel,items.length);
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
