import { Panel, rubber, shell, edge, orange, flare, lamp, trim, soft, ink, glass } from './avatar-shell'

// Pivot bearing, machined hub and keyed centre cap, viewed from the outer side.
function hub(p:Panel, s:number, x:number, r:number) {
  p.disc(ink,s*x,0,0,r,15)
  p.disc(trim,s*(x+8),0,0,r*.82,5)
  p.disc(rubber,s*(x+12),0,0,r*.66,5)
  p.disc(orange,s*(x+15),0,0,r*.46,3)
  p.disc(ink,s*(x+18),0,0,r*.23,4,6)
  for (const a of [0,2.094,4.189]) {
    p.disc(edge,s*(x+12),Math.cos(a)*r*.74,Math.sin(a)*r*.74,2,3,8)
  }
}

export function neck() {
  const p = new Panel()
  p.loft(rubber, [[-12,56,56],[52,49,49],[134,53,53],[175,51,51]])
  for (let i = 0; i < 7; ++i) p.ring(i === 3 ? trim : soft, 51+12*i, 54,54,8)
  return p.build('Cervical joint')
}

export function upperArm(s:number) {
  const p = new Panel()
  p.oval(rubber,0,0,0,72,67,74)
  p.loft(soft,[[-311,35,35],[-262,47,48],[-160,53,63],[-93,55,65],[-38,53,53]])
  p.loft(shell,[[-251,36,44,0,2,.45],[-245,48,53,0,2],[-181,56,64,0,0],
    [-123,60,67,0,0],[-104,57,63,0,0,.75],[-97,46,56,0,0,.35]])
  p.ring(ink,-246,49,54,14)
  p.ring(orange,-237,51,55,7)
  for (let i = 0; i < 4; i++) p.ring(trim,-256-i*10,44-i,47-i,4)
  // Floating shoulder pad, tipped toward the outer deltoid.
  p.loft(shell,[[-105,49,60,s*8,0,.55],[-98,64,74,s*12],[-38,83,88,s*9],
    [14,82,86,s*4],[48,70,73],[65,46,54],[73,19,28]],.82)
  p.loft(orange,[[-93,69,78,s*11],[-75,77,83,s*11],[-72,78,83,s*11]])
  p.loft(ink,[[-72,78,83,s*11],[-66,79,84,s*11]])
  hub(p,s,86,43)
  p.box(rubber,s*5,-30,87,50,22,7,3)
  p.box(lamp,s*5,-30,92,36,5,3,1)
  p.box(ink,0,-158,65,29,45,5,2)
  for (let i = 0; i < 4; ++i) p.box(i === 3 ? orange : trim,0,-144-i*9,69,19,4,3)
  return p.build('Shoulder and biceps')
}

export function forearm(s:number) {
  const p = new Panel()
  p.oval(rubber,0,0,0,46,47,47)
  p.oval(soft,0,-10,32,38,42,26)
  hub(p,s,42,33)
  p.loft(rubber,[[-284,29,26],[-240,32,33],[-174,38,39],[-68,47,54],[-24,41,42]])
  p.loft(shell,[[-222,33,33,0,0,.55],[-214,40,39],[-158,45,45,0,2],
    [-82,53,58,0,3],[-54,51,55],[-39,43,44,0,0,.7]],.74)
  p.loft(edge,[[-208,12,9,0,34],[-183,22,11,0,41],[-73,32,10,0,53],[-61,22,7,0,51]],.65)
  p.box(rubber,0,-126,58,28,104,10,5,0,.143)
  p.box(orange,0,-126,64,17,88,5,2,0,.143)
  p.box(lamp,0,-97,71,7,16,4,1)
  p.ring(ink,-229,40,40,32)
  p.ring(orange,-224,41,41,14)
  p.ring(trim,-246,37,36,5)
  p.oval(rubber,0,-265,0,33,31,30)
  for (let i = 0; i < 4; i++) p.box(ink,s*47,-84-10*i,-18,10,5,27,0,0,.27)
  return p.build('Forearm guard')
}

export function thigh(s:number) {
  const p = new Panel()
  p.oval(ink,0,0,0,71,81,83)
  p.loft(soft,[[-433,50,55],[-337,61,63],[-149,82,92,0,1],[-53,82,81],[-22,68,74]])
  p.loft(shell,[[-360,51,51,0,-4,.5],[-349,67,69,0,-4],[-251,77,86,0,-4],
    [-160,87,94,0,-2],[-111,88,96],[-84,80,88],[-73,66,74,0,0,.65]],.81)
  p.loft(rubber,[[-358,15,7,0,57],[-326,24,12,0,62],[-222,41,19,0,68],
    [-135,41,14,0,86],[-97,32,10,0,87]],.76)
  p.loft(edge,[[-300,7,5,0,73],[-271,13,7,0,77],[-150,20,7,0,91],[-117,13,6,0,93]],.64)
  p.box(ink,s*78,-207,5,15,219,40,6,-s*.095)
  p.box(orange,s*87,-207,5,6,186,24,3,-s*.095)
  p.loft(trim,[[-321,17,5,0,-69],[-270,29,6,0,-79],[-168,41,8,0,-96],[-96,31,6,0,-88]],.73)
  p.loft(edge,[[-316,14,5,0,-73],[-259,26,7,0,-86],[-163,37,8,0,-100],[-103,30,7,0,-94]],.73)
  p.box(rubber,0,-163,-107,44,45,6,3)
  for (let i = 0; i < 3; ++i) p.box(i === 1 ? orange : trim,0,-154-i*9,-111,28,4,4)
  for (let i = 0; i < 3; i++) p.box(ink,0,-241-i*17,88-i*2.5,43,7,10,0,0,-.16)
  p.ring(ink,-352,68,70,23,-4)
  p.ring(orange,-336,69,72,12,-4)
  for (let i = 0; i < 4; ++i) p.ring(i === 0 ? trim : rubber,-373-11*i,60-i,61-i,6)
  return p.build('Femoral shell')
}

export function shin(s:number) {
  const p = new Panel()
  p.oval(rubber,0,0,0,58,60,59)
  p.loft(rubber,[[-425,37,40],[-353,37,43],[-148,61,69,0,14],[-35,47,60],[-5,49,56]])
  hub(p,s,53,43)
  p.loft(shell,[[-73,25,24,0,-45,.6],[-49,42,29,0,-46],[0,56,34,0,-41],
    [36,54,34,0,-38],[58,39,23,0,-40]],.68)
  p.box(orange,0,-10,-75,24,40,6,2)
  p.loft(edge,[[-310,8,7,0,-44],[-239,18,11,0,-47],[-141,22,10,0,-54],[-115,20,8,0,-54]],.77)
  p.box(ink,0,-167,-65,17,58,6,2,0,-.06)
  p.loft(shell,[[-334,34,40,0,0,.6],[-327,42,47],[-245,53,60,0,9],[-167,65,73,0,16],
    [-111,67,75,0,19],[-83,61,70,0,12],[-68,53,57,0,5,.7]],.82)
  p.ring(ink,-94,67,74,15,16)
  p.ring(orange,-111,68,76,18,19)
  p.loft(rubber,[[-324,13,6,0,43],[-301,22,8,0,50],[-178,35,9,0,84],[-128,33,9,0,90]],.61)
  p.box(trim,0,-233,80,15,133,9,3,0,.25)
  for (let i = 0; i < 3; ++i) p.box(orange,0,-144-i*11,100-i*3,39,5,4,1)
  p.ring(ink,-338,44,47,20)
  p.ring(edge,-354,41,46,10)
  for (let i = 0; i < 4; i++) p.ring(soft,-367-i*12,38,42,6)
  return p.build('Calf and patella')
}

export function shoe(s:number) {
  const p = new Panel()
  p.loft(ink,[[-85,54,128,0,-51],[-81,59,138,0,-54],[-64,60,139,0,-54]],.64)
  p.loft(edge,[[-68,60,140,0,-54,.6],[-62,62,139,0,-54],[-46,60,135,0,-54],[-39,54,127,0,-53]],.64)
  p.loft(shell,[[-56,59,136,0,-54],[-36,58,132,0,-52],[-19,56,118,0,-39],
    [-3,51,85,0,-12],[18,48,66,0,7],[29,44,56,0,8]],.73)
  p.loft(soft,[[-34,29,53,0,-112],[1,33,42,0,-74],[22,30,28,0,-49]],.78)
  for (let i = 0; i < 4; i++) {
    p.box(i ? edge : orange,0,13-i*11,-78-i*18,62,6,10,2,0,-.55)
    p.box(ink,0,-77,-114+i*40,121,10,5)
  }
  p.ring(rubber,22,47,53,20,5)
  p.box(rubber,0,-20,74,79,44,17,6)
  p.box(orange,0,-23,84,66,18,6,2)
  p.box(flare,0,8,73,18,48,8,2,0,-.28)
  hub(p,s,44,31)
  return p.build('Track shoe')
}

export function glove(s:number) {
  const p = new Panel()
  p.loft(rubber,[[-19,26,23],[10,34,25],[38,44,24],[76,46,19],[93,36,14]],.68,16)
  p.loft(shell,[[12,21,6,0,21],[26,29,7,0,22],[67,37,7,0,18],[78,30,5,0,16]],.61,16)
  p.box(ink,0,43,29,32,40,6,3,0,-.09)
  p.box(glass,0,43,33,25,34,3,1,0,-.09)
  for (let i = 0; i < 3; ++i) p.box(i === 2 ? lamp : orange,0,34+i*9,37-i,15,4,2)
  p.box(soft,-s*16,41,-18,47,54,14,5,s*.24)
  p.box(soft,s*26,51,-16,25,40,11,5,-s*.13)
  p.ring(orange,6,35,26,8)
  return p.build('Motion glove')
}

export function digit(radius:number, tip:boolean, metacarpal:boolean) {
  const p = new Panel(), r = radius
  p.loft(rubber,[[-4,r*.8,r*.8],[3,r,r],[18,r*.89,r*.86],[26,r*.8,r*.82],[30,r*.65,r*.66]],.92,10)
  if (!metacarpal) {
    p.oval(soft,0,0,0,r*1.03,7,r*1.01,10)
    p.loft(tip ? orange : shell,[[4,r*.65,r*.4,0,r*.45,.54],[7,r*.95,r*.74,0,r*.38],
      [20,r*.83,r*.67,0,r*.39],[22,r*.69,r*.52,0,r*.42]],.83,10)
    if (tip) p.oval(soft,0,24,0,r*.88,7,r*.91,10)
  }
  return p.build(metacarpal ? 'Metacarpal' : tip ? 'Fingertip' : 'Phalanx')
}
