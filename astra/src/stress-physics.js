import * as C from 'cannon-es';

// Cannon's SAP list is sorted by the lower AABB edge. Use the same edges
// for rejection (long beams and thin panes have very loose bounding spheres).
class BoxSweep extends C.SAPBroadphase {
  collisionPairs(world,left,right){
    if(this.dirty){this.sortList();this.dirty=false}
    const list=this.axisList;
    for(let i=0;i<list.length;i++){
      const a=list[i],lo=a.aabb.lowerBound,hi=a.aabb.upperBound;
      for(let j=i+1;j<list.length;j++){
        const b=list[j],min=b.aabb.lowerBound,max=b.aabb.upperBound;
        if(min.x>hi.x)break;
        if(min.y>hi.y||min.z>hi.z||max.y<lo.y||max.z<lo.z)continue;
        if(this.needBroadphaseCollision(a,b)){
          left.push(a);
          right.push(b);
        }
      }
    }
  }
}

// Keep touching pairs by immutable body id. Removing dozens of broken
// panes can change the array index of every remaining body in one step.
class Contacts {
  pairs=new Set();
  key(a,b){
    const hi=Math.max(a.id,b.id);
    return hi*(hi-1)/2+Math.min(a.id,b.id);
  }
  get(a,b){return this.pairs.has(this.key(a,b))}
  set(a,b,value){
    const key=this.key(a,b);
    if(value)this.pairs.add(key);
    else this.pairs.delete(key);
  }
  reset(){this.pairs.clear()}
  setNumObjects(){}
}

export function configureTower(world){
  world.broadphase=new BoxSweep(world);
  world.collisionMatrix=new Contacts();
  world.collisionMatrixPrevious=new Contacts();
  world.solver.iterations=9;
}

// Project the lowest rotated corner back to the plane after integration.
// Keep a sub-millimetre contact and the incoming velocity so Cannon resolves
// the impact, restitution and torque in its next 1/120 s contact solve.
export function limitFloorPenetration(world){
  for(const b of world.bodies){
    if(!b.mass||b.position.y>b.boundingRadius)continue;
    if(b.aabbNeedsUpdate)b.updateAABB();
    const depth=-b.aabb.lowerBound.y;
    if(depth>0.0005){
      b.position.y+=depth-0.0005;
      b.aabbNeedsUpdate=true;
    }
  }
}
