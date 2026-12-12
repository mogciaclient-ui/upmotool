import "server-only";
import {cookies} from 'next/headers';
import {nativeAction,popupResult,sealNativeCookie,openNativeCookie} from './native-login';
import {startLogin,finishLogin} from './auth';
import {oidcSettings} from './config';
export async function nativeLogin(request:Request){
 const s=oidcSettings(),jar=await cookies(),options={httpOnly:true,secure:s.secure,sameSite:'lax' as const,path:'/'};
 return nativeAction(request,{origin:s.origin,issuer:s.issuer,callback:s.callback,clientId:s.clientId,start:startLogin,finish:url=>finishLogin(new Request(url)),
 read:async()=>jar.get('upmo-native-login')?.value,write:async(value,ttl)=>{jar.set('upmo-native-login',value,{...options,maxAge:ttl});},
 protect:value=>sealNativeCookie(value,s.key,s.origin),reveal:value=>openNativeCookie(value,s.key,s.origin),
 markPopup:async state=>{jar.set('upmo-popup-login',state,{...options,maxAge:600});}
 });
}
export async function upmoCallback(request:Request){
 const s=oidcSettings(),jar=await cookies(),state=new URL(request.url).searchParams.get('state'),popup=Boolean(state&&jar.get('upmo-popup-login')?.value===state);
 try{const target=await finishLogin(request);if(popup)return popupResult(s.origin,state!,true,'/');return Response.redirect(target,303);}
 catch(error){if(popup)return popupResult(s.origin,state!,false,'/');throw error;}
 finally{if(popup)jar.delete('upmo-popup-login');}
}
