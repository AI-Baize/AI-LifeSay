package org.aibaize.lifesay.standalone;
import java.security.PublicKey;
import java.security.GeneralSecurityException;
import java.util.*;
import org.json.*;

/** Closed-by-default admission core. Bridge must only supply app-compiled pins and verified caregiver context. */
final class StandaloneNativeAdmission {
  private static final String PROFILE="lifesay-standalone-listen-v1";
  record Pin(String scope,String version,String manifestHash,String archiveHash,boolean paid,int minCode,
     String kind,Set<String> ids,String entitlement,PublicKey packageSigner,PublicKey grantSigner,PublicKey wrapSigner){}
  record Ticket(byte[] grant,byte[] grantSignature,byte[] wrap,byte[] wrapSignature){}
  record Admission(String handle,String catalogDigest,JSONArray catalog){}
  static Admission open(byte[] zip, Pin pin, Ticket ticket, StandaloneDeviceEnvelope.Device device,
      int appCode,int ageMonths,boolean caregiver,StandaloneCapabilityVault vault,long now)throws Exception{
    if(pin==null||pin.minCode<1||appCode<pin.minCode||ageMonths<36||ageMonths>71||!caregiver||vault==null)throw deny();
    if(pin.paid?(ticket==null||device==null||pin.entitlement==null):(ticket!=null||pin.entitlement!=null||!pin.ids.equals(Collections.singleton("P9-MUS-12"))))throw deny();
    StandaloneStoredArchive input=StandaloneStoredArchive.admit(zip,pin.archiveHash,pin.manifestHash,pin.packageSigner);
    String manifest=new String(input.manifest(),java.nio.charset.StandardCharsets.UTF_8);
    JSONObject m=new JSONObject(manifest);
    keys(m,"profile,project,appId,scope,version,userGroup,policy,minAppCode,catalog,resources");
    same(m,"profile",PROFILE);same(m,"project","aienglish");same(m,"appId","org.aibaize.lifesay");same(m,"scope",pin.scope);
    same(m,"version",pin.version);same(m,"userGroup","parent-assisted-36-71m");same(m,"policy",pin.paid?"independent-paid":"signed-free");
    if(integer(m,"minAppCode",1,Integer.MAX_VALUE)!=pin.minCode)throw deny();
    JSONArray r=array(m,"resources",1,400), cat=array(m,"catalog",1,25);
    Map<String,StandaloneCapabilityVault.Asset> assets=new LinkedHashMap<>();
    for(int i=0;i<r.length();i++){
      JSONObject item=r.getJSONObject(i);keys(item,"path,mime,sha256,bytes");String path=string(item,"path",120),digest=string(item,"sha256",64);
      if(!path.matches("media/[A-Za-z0-9_-]+\\.(wav|webp)")||!digest.matches("[a-f0-9]{64}"))throw deny();
      String mime=path.endsWith(".wav")?"audio/wav":"image/webp";same(item,"mime",mime);
      if(assets.putIfAbsent(path,new StandaloneCapabilityVault.Asset(mime,digest,integer(item,"bytes",1,16*1024*1024)))!=null)throw deny();
    }
    Set<String> ids=new HashSet<>(),used=new HashSet<>();
    for(int i=0;i<cat.length();i++){
      JSONObject item=cat.getJSONObject(i);keys(item,"id,title,kind,pages");
      String id=string(item,"id",80);if(!ids.add(id)||!id.matches("[A-Z][A-Z0-9-]{1,79}"))throw deny();
      if(!"rhythm".equals(pin.kind)&&!"story".equals(pin.kind))throw deny();
      same(item,"kind",pin.kind);string(item,"title",100);JSONArray pages=array(item,"pages",1,12);
      for(int j=0;j<pages.length();j++){
        JSONObject page=pages.getJSONObject(j);keys(page,"audio,image,cues");
        String image=string(page,"image",120),audio=string(page,"audio",120);
        asset(assets,image,"image/webp");asset(assets,audio,"audio/wav");used.add(image);used.add(audio);
        JSONArray cues=array(page,"cues",1,12);double previous=0;
        for(int k=0;k<cues.length();k++){
          JSONObject cue=cues.getJSONObject(k);keys(cue,"start,end,text,text_zh,speaker");
          double start=number(cue,"start"),end=number(cue,"end");if(start<previous||end<=start||end>1800)throw deny();
          string(cue,"text",400);string(cue,"text_zh",400);string(cue,"speaker",60);previous=end;
        }
      }
    }
    if(!ids.equals(pin.ids)||!used.equals(assets.keySet()))throw deny();
    input.requireExactPaths(used,pin.paid);
    StandaloneDeviceEnvelope.Lease lease=null;
    boolean admitted=false;
    try {
      if(pin.paid)lease=StandaloneDeviceEnvelope.verifyThenUnwrap(
        new StandaloneDeviceEnvelope.Route(pin.scope,pin.version,pin.manifestHash,pin.archiveHash,pin.entitlement,pin.grantSigner,pin.wrapSigner),
        ticket.grant,ticket.grantSignature,ticket.wrap,ticket.wrapSignature,device,now);
      String deviceHash=pin.paid?device.spkiHash():null;
      final StandaloneDeviceEnvelope.Lease owned=lease;
      StandaloneCapabilityVault.VerifiedSource source=new StandaloneCapabilityVault.VerifiedSource(){
        public String archiveDigest(){return pin.archiveHash;}
        public byte[] readVerifiedPlaintext(String path)throws Exception {
          byte[] bytes=input.media(path,pin.paid);
          return owned==null?bytes:StandaloneDeviceEnvelope.openAsset(owned,pin.manifestHash,path,bytes,System.currentTimeMillis());
        }
        public void close(){if(owned!=null)owned.close();}
      };
      // No handle is minted for a partial or mismatched archive.
      for(String path:used){
        byte[] plain=source.readVerifiedPlaintext(path);
        try{StandaloneCapabilityVault.Asset expected=assets.get(path);if(plain.length!=expected.size||!StandaloneDeviceEnvelope.digest(plain).equals(expected.digest))throw deny();}
        finally{Arrays.fill(plain,(byte)0);}
      }
      String handle=vault.open(new StandaloneCapabilityVault.VerifiedPackage(pin.manifestHash,pin.archiveHash,deviceHash,pin.paid,
         lease==null?Long.MAX_VALUE:lease.expiresAt,assets,source),deviceHash);
      admitted=true;return new Admission(handle,pin.manifestHash,cat);
    }finally{if(!admitted&&lease!=null)lease.close();}
  }
  private static void asset(Map<String,StandaloneCapabilityVault.Asset> assets,String path,String type)throws GeneralSecurityException{
    if(assets.get(path)==null||!type.equals(assets.get(path).mime))throw deny();
  }
  private static JSONArray array(JSONObject o,String key,int min,int max)throws Exception{
    JSONArray a=o.getJSONArray(key);if(a.length()<min||a.length()>max)throw deny();return a;
  }
  private static String string(JSONObject o,String key,int max)throws Exception{
    Object v=o.get(key);if(!(v instanceof String))throw deny();String s=(String)v;
    if(s.isEmpty()||s.length()>max||s.matches("(?s).*[\\x00-\\x1F<>].*"))throw deny();return s;
  }
  private static double number(JSONObject o,String key)throws Exception{
    Object n=o.get(key);if(!(n instanceof Number))throw deny();double d=((Number)n).doubleValue();if(!Double.isFinite(d))throw deny();return d;
  }
  private static int integer(JSONObject o,String key,int min,int max)throws Exception{
    double d=number(o,key);if(d!=Math.floor(d)||d<min||d>max)throw deny();return (int)d;
  }
  private static void same(JSONObject o,String key,String expected)throws Exception{if(expected==null||!expected.equals(o.get(key)))throw deny();}
  private static void keys(JSONObject o,String expected)throws GeneralSecurityException{
    Set<String> allowed=new HashSet<>(Arrays.asList(expected.split(",")));
    for(Iterator<String> i=o.keys();i.hasNext();)if(!allowed.remove(i.next()))throw deny();
    if(!allowed.isEmpty())throw deny();
  }
  private static GeneralSecurityException deny(){return new GeneralSecurityException("STANDALONE_NATIVE_ADMISSION_REJECTED");}
}