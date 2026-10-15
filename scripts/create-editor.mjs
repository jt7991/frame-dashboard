import PocketBase from 'pocketbase';
const { POCKETBASE_URL='http://127.0.0.1:8090', PB_ADMIN_EMAIL, PB_ADMIN_PASSWORD, EDITOR_EMAIL, EDITOR_PASSWORD }=process.env;
if(!PB_ADMIN_EMAIL||!PB_ADMIN_PASSWORD||!EDITOR_EMAIL||!EDITOR_PASSWORD){
  console.error('Set PB_ADMIN_EMAIL, PB_ADMIN_PASSWORD, EDITOR_EMAIL and EDITOR_PASSWORD. Optionally set POCKETBASE_URL.');process.exit(1);
}
if(EDITOR_PASSWORD.length<12){console.error('Use an editor password of at least 12 characters.');process.exit(1);}
const pb=new PocketBase(POCKETBASE_URL);
try{
  await pb.collection('_superusers').authWithPassword(PB_ADMIN_EMAIL,PB_ADMIN_PASSWORD);
  await pb.collection('users').create({email:EDITOR_EMAIL,password:EDITOR_PASSWORD,passwordConfirm:EDITOR_PASSWORD});
  console.log(`Editor account created: ${EDITOR_EMAIL}`);
}catch(error){console.error(error.message,error.response?.data||'');process.exit(1);}
