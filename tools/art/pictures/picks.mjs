// Ảnh tám ô chọn nhân vật: đúng ảnh chân dung game chụp cho thẻ học sinh
export default async page=>{
  await page.open();
  const shots=await page.eval(async()=>{
    const {photographAvatar}=await import('/avatar-preview.js'),{CHARACTERS}=await import('/student.js'),out={};
    for(const {id,hair} of CHARACTERS){
      const [body,gender,face]=id.split('-'),c=document.createElement('canvas');c.width=880;c.height=1000;
      if(!await photographAvatar(c,{body,gender,face,hair}))throw new Error('Trình duyệt này không có WebGL');
      out['pick_'+id]=c.toDataURL();
    }
    return out;
  });
  for(const [name,url] of Object.entries(shots))page.save(name,url);
};
