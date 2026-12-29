package org.aibaize.lifesay.standalone;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.concurrent.*;
import java.util.regex.*;

/** Offline SAF transport; intentionally NOT registered in MainActivity. */
@CapacitorPlugin(name="LifeSayStandaloneProofExchange")
public final class StandaloneProofExchangeCandidate extends Plugin {
 private static final boolean APPROVED_FOR_ACTIVATION=R28FormalReleaseGate.RELEASE_ENABLED;
 private static final int MAX=8192;
 private final Handler main=new Handler(Looper.getMainLooper());
 private final ExecutorService io=Executors.newSingleThreadExecutor();
 private final StandaloneAndroidRequestBridge bridge=new StandaloneAndroidRequestBridge();
 private StandaloneNativeAdmission.Pin outstanding;
 private byte[] writing;
 private boolean busy;
 private volatile boolean destroyed;
 @PluginMethod public void available(PluginCall call){JSObject o=new JSObject();boolean ready=false;org.json.JSONArray routes=new org.json.JSONArray();try{if(configured()){
   if(checkChoice(call,"music")!=null)routes.put("music");if(checkChoice(call,"stories")!=null)routes.put("stories");ready=routes.length()>0;
 }}catch(Exception denied){ready=false;routes=new org.json.JSONArray();}o.put("available",ready);if(ready)o.put("routes",routes);call.resolve(o);}
 @PluginMethod public void exportRequest(PluginCall call){
  main.post(()->{
   if(busy){call.reject("STANDALONE_EXCHANGE_BUSY");return;}
   try{
    StandaloneNativeAdmission.Pin pin=checked(call);
    if(outstanding!=null)throw denied();
    writing=bridge.begin(getContext(),pin).wire();
    outstanding=pin;busy=true;
    startActivityForResult(call,save("LifeSay-device-request.json"),"requestDestination");
   }catch(Exception e){fail(call);}
  });
 }
 @PluginMethod public void answerChallenge(PluginCall call){
  main.post(()->{
   if(busy){call.reject("STANDALONE_EXCHANGE_BUSY");return;}
   try{
    if(checked(call)!=outstanding)throw denied();
    busy=true;
    Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
      .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).putExtra(Intent.EXTRA_ALLOW_MULTIPLE,false);
    Intent systemPicker=new Intent(i).setPackage("com.google.android.documentsui");
    if(systemPicker.resolveActivity(getContext().getPackageManager())!=null)i=systemPicker;
    startActivityForResult(call,i,"challengeSource");
   }catch(Exception e){fail(call);}
  });
 }
 @PluginMethod public void cancel(PluginCall call){
  main.post(()->{if(busy){call.reject("STANDALONE_EXCHANGE_BUSY");return;}reset();call.resolve();});
 }
 @ActivityCallback private void requestDestination(PluginCall call,ActivityResult result){store(call,result,true);}
 @ActivityCallback private void proofDestination(PluginCall call,ActivityResult result){store(call,result,false);}
 @ActivityCallback private void challengeSource(PluginCall call,ActivityResult result){
  try{
   if(call==null||!busy||checked(call)!=outstanding)throw denied();
   Uri uri=uri(result);StandaloneNativeAdmission.Pin pin=outstanding; android.util.Log.i("LifeSayR28Proof","challenge_uri_ok");
   io.execute(()->{
    try{
     StandaloneDeviceProof.Input challenge=ProofExchangeWire.parseChallenge(read(uri)); android.util.Log.i("LifeSayR28Proof","challenge_wire_ok");
     if(destroyed||checked(call)!=pin)throw denied();
     var proof=bridge.answer(getContext(),pin,challenge); android.util.Log.i("LifeSayR28Proof","challenge_verified_and_answered");
     main.post(()->{try{
      if(checked(call)!=pin||outstanding!=pin||!busy)throw denied();
      writing=proof.toIssuerJson().getBytes(StandardCharsets.UTF_8);
      startActivityForResult(call,save("LifeSay-device-proof.json"),"proofDestination");
     }catch(Exception e){fail(call);}});
    }catch(Exception e){main.post(()->fail(call));}
   });
  }catch(Exception e){fail(call);}
 }
 private void store(PluginCall call,ActivityResult result,boolean keep){
  try{
   if(call==null||!busy||checked(call)!=outstanding||writing==null)throw denied();
   Uri uri=uri(result);byte[] payload=writing;StandaloneNativeAdmission.Pin pin=outstanding;
   io.execute(()->{
    try{
     if(destroyed||checked(call)!=pin)throw denied();
     try(OutputStream s=getContext().getContentResolver().openOutputStream(uri,"wt")){
      if(s==null)throw new IOException();s.write(payload);s.flush();
     }
     main.post(()->{try{if(checked(call)!=pin)throw denied();}catch(Exception e){fail(call);return;}wipe();busy=false;if(!keep)reset();
       JSObject o=new JSObject();o.put("saved",true);call.resolve(o);});
    }catch(Exception e){main.post(()->fail(call));}
   });
  }catch(Exception e){fail(call);}
 }
 private StandaloneNativeAdmission.Pin checked(PluginCall call)throws GeneralSecurityException {
  return checkChoice(call,call.getString("route"));
 }
 private StandaloneNativeAdmission.Pin checkChoice(PluginCall call,String route)throws GeneralSecurityException {
  Integer age=call.getInt("ageMonths");String h="music".equals(route)?"6a24d73ac05a069ca339617f2d0a3e76a40cffcd94ffbc7a65aeff374daf5af5":"stories".equals(route)?"a20c4f908aba6c7f70865aa0c4983ef3dc2cd9ff5d434c19b2679a3905da5653":null;
  if(!configured()||destroyed||getActivity()==null||age==null||age<36||age>71||
    !Boolean.TRUE.equals(call.getBoolean("caregiverPresent",false))||h==null||!h.matches("[a-f0-9]{64}"))throw denied();
  var r=StandaloneReleasePins.exact(h);if(r==null||!r.paid())throw denied();
  R28FormalReleaseGate.verify(getContext(),r,age,true);
  return r;
 }
 private static boolean configured(){return APPROVED_FOR_ACTIVATION&&StandaloneAndroidRequestBridge.ENABLED&&
   StandaloneAndroidChallengeCoordinator.ENABLED&&R28FormalReleaseGate.configured();}
 private static Intent save(String name){return new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
   .setType("application/json").putExtra(Intent.EXTRA_TITLE,name).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION);}
 private static Uri uri(ActivityResult r)throws GeneralSecurityException{
  if(r==null||r.getResultCode()!=Activity.RESULT_OK||r.getData()==null)throw denied();
  Intent data=r.getData();Uri u=data.getData();android.content.ClipData clips=data.getClipData();
  if(clips!=null){
   if(clips.getItemCount()!=1)throw denied();Uri selected=clips.getItemAt(0).getUri();
   if(selected==null||(u!=null&&!u.equals(selected)))throw denied();u=selected;
  }
  if(u==null||!"content".equals(u.getScheme()))throw denied();return u;
 }
 private byte[] read(Uri u)throws IOException{
  try(InputStream in=getContext().getContentResolver().openInputStream(u);ByteArrayOutputStream out=new ByteArrayOutputStream()){
   if(in==null)throw new IOException();byte[] b=new byte[1024];int n;
   while((n=in.read(b))!=-1){if(n<1||n>MAX-out.size())throw new IOException();out.write(b,0,n);}return out.toByteArray();
  }
 }
 private static GeneralSecurityException denied(){return new GeneralSecurityException("STANDALONE_EXCHANGE_NOT_ADMITTED");}
 private void wipe(){if(writing!=null)java.util.Arrays.fill(writing,(byte)0);writing=null;}
 private void reset(){wipe();busy=false;outstanding=null;bridge.cancel();}
 private void fail(PluginCall call){reset();if(call!=null)call.reject("STANDALONE_EXCHANGE_NOT_COMPLETED");}
 @Override protected void handleOnDestroy(){destroyed=true;io.shutdownNow();reset();}
}