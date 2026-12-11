export function isAllowedOrigin(origin,host,allowedOrigins=[]){
  if(!origin)return true;
  return origin===`http://${host}`||origin===`https://${host}`||allowedOrigins.includes(origin);
}
