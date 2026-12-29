
package org.aibaize.lifesay.standalone;

import android.media.AudioAttributes;
import android.media.MediaDataSource;
import android.media.MediaPlayer;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.annotation.ActivityCallback;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;
import java.util.Arrays;
import android.util.Base64;

/**
 * Formal candidate; production enablement requires review and original APK signer. Native admission alone creates a VerifiedPackage.
 * No method accepts plaintext clips, ABS paths, license booleans, or a raw wrapped key.
 */
@CapacitorPlugin(name="LifeSayStandaloneProtected")
public final class StandaloneProtectedMediaPlugin extends Plugin {

  private final StandaloneCapabilityVault vault=new StandaloneCapabilityVault(System::currentTimeMillis,android.os.SystemClock::elapsedRealtime);
  private final Handler main=new Handler(Looper.getMainLooper());
  private MediaPlayer player;
  private VaultData data;
  private volatile ActiveAcceptance activeAcceptance;
  private record Track(int itemIndex,int page,String itemId,String title,String audio){}
  private record ActiveAcceptance(String handle,String digest,StandaloneNativeAdmission.Pin pin,int age,boolean caregiver,long deadlineElapsed,java.util.List<Track> tracks){}
  private int trackCursor=-1;
  private boolean foregroundPaused=false, prepared=false; // main looper; retain authenticated track and position
  private final StandaloneMediaForegroundService.Controller controller=new StandaloneMediaForegroundService.Controller(){
    public String title(){ActiveAcceptance a=activeAcceptance;return a!=null&&trackCursor>=0&&trackCursor<a.tracks().size()?a.tracks().get(trackCursor).title():"课程音频";}
    public boolean playing(){try{return player!=null&&player.isPlaying();}catch(Exception e){return false;}}
    public void pauseOrResume(){
      try{ActiveAcceptance a=activeAcceptance;if(a==null||player==null)throw new SecurityException();assertActive(a.handle(),a.digest());if(player.isPlaying()){player.pause();foregroundPaused=true;}else{foregroundPaused=false;if(prepared)player.start();}StandaloneMediaForegroundService.update();}
      catch(Exception e){stopPlayer();}
    }
    public void skipScene(int delta){
      try{ActiveAcceptance a=activeAcceptance;if(a==null||trackCursor<0||trackCursor>=a.tracks().size())throw new SecurityException();
        int item=a.tracks().get(trackCursor).itemIndex()+delta;
        for(int i=0;i<a.tracks().size();i++)if(a.tracks().get(i).itemIndex()==item){foregroundPaused=false;playTrack(a,i);return;}
      }catch(Exception e){stopPlayer();}
    }
    public void stop(){stopPlayer();}
  };
  private static java.util.List<Track> catalogTracks(org.json.JSONArray catalog)throws Exception{
    java.util.ArrayList<Track> tracks=new java.util.ArrayList<>();
    for(int i=0;i<catalog.length();i++){org.json.JSONObject item=catalog.getJSONObject(i);org.json.JSONArray pages=item.getJSONArray("pages");
      for(int p=0;p<pages.length();p++)tracks.add(new Track(i,p,item.getString("id"),item.getString("title"),pages.getJSONObject(p).getString("audio")));
    }
    if(tracks.isEmpty())throw new SecurityException();return java.util.List.copyOf(tracks);
  }
  private final Runnable watchdog=new Runnable(){public void run(){
    ActiveAcceptance a=activeAcceptance;
    if(player==null)return;
    try{ if(a==null)throw new SecurityException();assertActive(a.handle(),a.digest()); }
    catch(Exception e){stopPlayer();if(a!=null){vault.close(a.handle());activeAcceptance=null;}return;}
    main.postDelayed(this,250);
  }};
  private boolean identityReady(){try{R28FormalReleaseGate.verifyIdentity(getContext());return true;}catch(Exception e){return false;}}
  private ActiveAcceptance assertActive(String handle,String digest)throws Exception{
    ActiveAcceptance a=activeAcceptance;
    if(a==null||!a.handle().equals(handle)||!a.digest().equals(digest)||!R28FormalReleaseGate.activeWindow(android.os.SystemClock.elapsedRealtime(),a.deadlineElapsed()))throw new SecurityException();
    R28FormalReleaseGate.verifyMedia(getContext(),a.pin(),a.age(),a.caregiver());
    if(activeAcceptance!=a||!vault.valid(handle,digest))throw new SecurityException();
    return a;
  }
  @PluginMethod public void status(PluginCall call){
    JSObject o=new JSObject();boolean permitted=identityReady();o.put("available",permitted);if(!permitted)o.put("reason","FORMAL_STANDALONE_NATIVE_ADMISSION_NOT_CONFIGURED");call.resolve(o);
  }

  private final ExecutorService importer=Executors.newSingleThreadExecutor();
  private final AtomicBoolean picking=new AtomicBoolean();
  private volatile Pending pending;
  private volatile boolean destroyed;
  private static final class Pending {
    final byte[] archive; final StandaloneNativeAdmission.Pin pin;
    Pending(byte[] archive,StandaloneNativeAdmission.Pin pin){this.archive=archive;this.pin=pin;}
  }
  @PluginMethod public void openFromPicker(PluginCall call){
    Integer age=call.getInt("ageMonths");Boolean guardian=call.getBoolean("caregiverPresent",false);
    if(!identityReady()||getActivity()==null||age==null||age<36||age>71||!Boolean.TRUE.equals(guardian)||!picking.compareAndSet(false,true)){
      call.reject("STANDALONE_NATIVE_NOT_ADMITTED");return;
    }
    try {startActivityForResult(call,picker("application/zip"),"archivePicked");}
    catch(Exception e){rejectImport(call);}
  }
  private Intent picker(String mime){return new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
    .setType(mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);}
  @ActivityCallback private void archivePicked(PluginCall call,ActivityResult result){
    if(call==null){picking.set(false);return;}
    Uri uri=picked(result);if(uri==null){rejectImport(call);return;}
    importer.execute(()->{
      try{
        byte[] archive=read(uri,80*1024*1024);
        StandaloneNativeAdmission.Pin pin=StandaloneReleasePins.exact(StandaloneDeviceEnvelope.digest(archive));
        if(pin==null||destroyed||!matchesKind(pin,call.getString("requestedKind")))throw new SecurityException();
        R28FormalReleaseGate.verifyMedia(getContext(),pin,call.getInt("ageMonths",0),Boolean.TRUE.equals(call.getBoolean("caregiverPresent",false)));
        pending=new Pending(archive,pin);
        if(pin.paid())main.post(()->{
          try{if(destroyed)throw new SecurityException();startActivityForResult(call,picker("application/json"),"ticketPicked");}
          catch(Exception e){rejectImport(call);}
        });else admit(call,null,true);
      }catch(Exception e){rejectImport(call);}
    });
  }
  @ActivityCallback private void ticketPicked(PluginCall call,ActivityResult result){
    if(call==null){pending=null;picking.set(false);return;}
    Uri uri=picked(result);if(uri==null){rejectImport(call);return;}
    importer.execute(()->{
      try{
        JSONObject o=new JSONObject(new String(read(uri,20*1024),StandardCharsets.UTF_8));
        if(o.length()!=4)throw new SecurityException();
        admit(call,new StandaloneNativeAdmission.Ticket(b64(o,"grant",4096),b64(o,"grantSignature",512),b64(o,"wrap",4096),b64(o,"wrapSignature",512)),true);
      }catch(Exception e){rejectImport(call);}
    });
  }
  // Stored candidates are not licenses. Native admission re-verifies the bytes and signed ticket.
  @PluginMethod public void listStored(PluginCall call){
    if(!identityReady()){call.reject("FORMAL_MEDIA_NOT_ADMITTED");return;}
    importer.execute(()->{try{
      var store=new StandaloneFormalArchiveStore(getContext());
      org.json.JSONArray rows=new org.json.JSONArray();
      String kind=call.getString("requestedKind");
      for(var pin:StandaloneReleasePins.all())if(matchesKind(pin,kind)&&store.hasCandidate(pin)){
        org.json.JSONObject row=new org.json.JSONObject();
        row.put("archiveHash",pin.archiveHash());row.put("scope",pin.scope());row.put("kind",pin.kind());row.put("paid",pin.paid());rows.put(row);
      }
      JSObject o=new JSObject();o.put("stored",rows);call.resolve(o);
    }catch(Exception e){call.reject("FORMAL_STORE_UNAVAILABLE");}});
  }
  @PluginMethod public void openStored(PluginCall call){
    Integer age=call.getInt("ageMonths");boolean guardian=Boolean.TRUE.equals(call.getBoolean("caregiverPresent",false));
    if(!identityReady()||destroyed||age==null||age<36||age>71||!guardian||!picking.compareAndSet(false,true)){
      call.reject("FORMAL_MEDIA_NOT_ADMITTED");return;
    }
    importer.execute(()->{try{
      var pin=StandaloneReleasePins.exact(call.getString("archiveHash"));
      if(pin==null||!matchesKind(pin,call.getString("requestedKind")))throw new SecurityException();
      R28FormalReleaseGate.verifyMedia(getContext(),pin,age,guardian);
      var saved=new StandaloneFormalArchiveStore(getContext()).loadUntrusted(pin);
      pending=new Pending(saved.archive(),pin);
      admit(call,saved.ticket(),false);
    }catch(Exception e){rejectImport(call);}});
  }
  private static boolean matchesKind(StandaloneNativeAdmission.Pin pin,String kind){
    return kind==null||(("rhythm".equals(kind)||"story".equals(kind))&&kind.equals(pin.kind()));
  }
  private void admit(PluginCall call,StandaloneNativeAdmission.Ticket ticket,boolean persist)throws Exception{
    Pending saved=pending;
    if(saved==null||destroyed||!identityReady())throw new SecurityException();
    StandaloneAndroidFormalDevice identity=new StandaloneAndroidFormalDevice(getContext(),saved.pin.minCode());
    // Require original application signer even for free assets; do not require a device key for free.
    int age=call.getInt("ageMonths",0);boolean caregiver=Boolean.TRUE.equals(call.getBoolean("caregiverPresent",false));
    int code=R28FormalReleaseGate.verifyMedia(getContext(),saved.pin,age,caregiver);
    StandaloneNativeAdmission.Admission opened=StandaloneNativeAdmission.open(saved.archive,saved.pin,ticket,
      saved.pin.paid()?identity:null,code,call.getInt("ageMonths",0),Boolean.TRUE.equals(call.getBoolean("caregiverPresent",false)),vault,System.currentTimeMillis());
    final java.util.List<Track> tracks=catalogTracks(opened.catalog());
    if(persist){
      try{new StandaloneFormalArchiveStore(getContext()).saveAdmitted(saved.pin,saved.archive,ticket);}
      catch(Exception e){vault.close(opened.handle());throw e;}
    }
    main.post(()->{
      if(destroyed){vault.close(opened.handle());rejectImport(call);return;}
      try{R28FormalReleaseGate.verifyMedia(getContext(),saved.pin,age,caregiver);}catch(Exception e){vault.close(opened.handle());rejectImport(call);return;}
      stopPlayer();ActiveAcceptance prior=activeAcceptance;if(prior!=null)vault.close(prior.handle());
      activeAcceptance=new ActiveAcceptance(opened.handle(),opened.catalogDigest(),saved.pin,age,caregiver,R28FormalReleaseGate.deadlineElapsed(android.os.SystemClock.elapsedRealtime()),tracks);
      pending=null;picking.set(false);
      JSObject o=new JSObject();o.put("scope",saved.pin.scope());o.put("archiveHash",saved.pin.archiveHash());o.put("handle",opened.handle());
      o.put("catalogDigest",opened.catalogDigest());o.put("catalog",opened.catalog());call.resolve(o);
    });
  }
  private void rejectImport(PluginCall call){pending=null;picking.set(false);call.reject("STANDALONE_IMPORT_NOT_COMPLETED");}
  private static boolean configured(){return R28FormalReleaseGate.configured();}
  private static Uri picked(ActivityResult r){
    if(r.getResultCode()!=Activity.RESULT_OK||r.getData()==null)return null;
    Uri uri=r.getData().getData();return uri!=null&&"content".equals(uri.getScheme())?uri:null;
  }
  private byte[] read(Uri uri,int limit)throws IOException {
    try(InputStream in=getContext().getContentResolver().openInputStream(uri);ByteArrayOutputStream out=new ByteArrayOutputStream()){
      if(in==null)throw new IOException();byte[] tmp=new byte[65536];int n;
      while((n=in.read(tmp))!=-1){if(n==0||n>limit-out.size())throw new IOException();out.write(tmp,0,n);}
      return out.toByteArray();
    }
  }
  private static byte[] b64(JSONObject o,String key,int max)throws Exception{
    Object s=o.get(key);if(!(s instanceof String))throw new SecurityException();
    String value=(String)s;if(value.length()>((max+2)/3)*4)throw new SecurityException();
    byte[] b=Base64.decode(value,Base64.NO_WRAP);
    if(b.length<1||b.length>max||!Base64.encodeToString(b,Base64.NO_WRAP).equals(value))throw new SecurityException();
    return b;
  }

  @PluginMethod public void readImage(PluginCall call){
    if(!configured()){call.reject("STANDALONE_NATIVE_NOT_ADMITTED");return;}
    byte[] bytes=null;
    try{
      String path=call.getString("asset");
      if(path==null||!path.endsWith(".webp"))throw new SecurityException();
      String handle=call.getString("handle"),digest=call.getString("catalogDigest");
      assertActive(handle,digest);bytes=vault.read(handle,digest,path,false);assertActive(handle,digest);
      JSObject result=new JSObject();result.put("mime","image/webp");result.put("data",Base64.encodeToString(bytes,Base64.NO_WRAP));call.resolve(result);
    }catch(Exception e){call.reject("STANDALONE_NATIVE_IMAGE_REJECTED");}
    finally{if(bytes!=null)Arrays.fill(bytes,(byte)0);}
  }
  @PluginMethod public void playProtected(PluginCall call){
    if(!configured()){call.reject("STANDALONE_NATIVE_NOT_ADMITTED");return;}
    String handle=call.getString("handle"), digest=call.getString("catalogDigest"), path=call.getString("asset");
    main.post(()->{
      stopPlayer();
      try{
        ActiveAcceptance a=assertActive(handle,digest);
        int target=-1;for(int k=0;k<a.tracks().size();k++)if(a.tracks().get(k).audio().equals(path)){target=k;break;}
        if(target<0)throw new SecurityException();
        // Stop existing ordinary listening playback; the protected lane remains separate.
        getContext().startService(new Intent(getContext(),org.aibaize.lifesay.ListeningService.class).setAction("stop"));
        playTrack(a,target);call.resolve();
      }catch(Exception ex){stopPlayer();call.reject("STANDALONE_NATIVE_PLAY_REJECTED");}
    });
  }
  private void playTrack(ActiveAcceptance a,int index)throws Exception{
    assertActive(a.handle(),a.digest());if(index<0||index>=a.tracks().size())throw new SecurityException();
    releasePlayer();trackCursor=index;
    Track track=a.tracks().get(index);
    byte[] clip=vault.read(a.handle(),a.digest(),track.audio(),true);
    data=new VaultData(clip,a.handle(),a.digest(),a.deadlineElapsed());assertActive(a.handle(),a.digest());
    MediaPlayer p=new MediaPlayer();player=p;
    p.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
    p.setWakeMode(getContext(),android.os.PowerManager.PARTIAL_WAKE_LOCK);
    p.setDataSource(data);
    p.setOnCompletionListener(mp->{
      if(player!=mp)return;
      try{if(index+1<a.tracks().size())playTrack(a,index+1);else stopPlayer();}catch(Exception e){stopPlayer();}
    });
    p.setOnErrorListener((mp,what,extra)->{if(player==mp)stopPlayer();return true;});
    p.setOnPreparedListener(mp->{if(player!=mp)return;try{
      assertActive(a.handle(),a.digest());prepared=true;if(!foregroundPaused)mp.start();
      StandaloneMediaForegroundService.attach(getContext(),controller);main.removeCallbacks(watchdog);main.post(watchdog);
      JSObject pos=new JSObject();pos.put("handle",a.handle());pos.put("itemId",track.itemId());pos.put("page",track.page());pos.put("scope",a.pin().scope());notifyListeners("standalonePosition",pos);
    }catch(Exception e){stopPlayer();}});
    p.prepareAsync();
  }
  // Foreground takeover can only pause existing audio, never authorize, decrypt or start a track.
  @PluginMethod public void pauseForForeground(PluginCall call){main.post(()->{
    try{if(player!=null){foregroundPaused=true;if(prepared&&player.isPlaying())player.pause();StandaloneMediaForegroundService.update();}
      JSObject r=new JSObject();r.put("paused",true);call.resolve(r);
    }catch(Exception e){call.reject("STANDALONE_PAUSE_REJECTED");}
  });}
  @PluginMethod public void foregroundPlaybackStatus(PluginCall call){main.post(()->{
    JSObject r=new JSObject();r.put("playing",player!=null&&!foregroundPaused&&(!prepared||controller.playing()));call.resolve(r);
  });}
  @PluginMethod public void stop(PluginCall call){main.post(()->{stopPlayer();call.resolve();});}
  @PluginMethod public void closeArchive(PluginCall call){main.post(()->{stopPlayer();String requested=call.getString("handle");vault.close(requested);ActiveAcceptance a=activeAcceptance;if(a!=null&&a.handle().equals(requested))activeAcceptance=null;call.resolve();});}
  @Override protected void handleOnDestroy(){ destroyed=true;pending=null;activeAcceptance=null;importer.shutdownNow();main.post(()->{stopPlayer();vault.clear();});super.handleOnDestroy(); }
  private void releasePlayer(){
    main.removeCallbacks(watchdog);prepared=false;MediaPlayer old=player;player=null;if(old!=null){try{old.reset();}catch(Exception ignored){}finally{old.release();}}
    VaultData oldData=data;data=null;if(oldData!=null)oldData.close();
  }
  private void stopPlayer(){releasePlayer();trackCursor=-1;foregroundPaused=false;StandaloneMediaForegroundService.detach(getContext(),controller);}
  private final class VaultData extends MediaDataSource {
    private byte[] clip;private final String handle,digest;
    private final long untilElapsed;
    VaultData(byte[] clip,String handle,String digest,long untilElapsed){this.clip=clip;this.handle=handle;this.digest=digest;this.untilElapsed=untilElapsed;}
    @Override public synchronized int readAt(long pos,byte[] target,int offset,int size) throws IOException{
      if(clip==null||activeAcceptance==null||!activeAcceptance.handle().equals(handle)||!R28FormalReleaseGate.activeWindow(android.os.SystemClock.elapsedRealtime(),untilElapsed)||!vault.valid(handle,digest))throw new IOException("STANDALONE_HANDLE_EXPIRED");
      if(pos<0||offset<0||size<0||offset>target.length-size)throw new IOException("INVALID_WINDOW");
      if(pos>=clip.length)return -1;
      int length=Math.min(size,clip.length-(int)pos);System.arraycopy(clip,(int)pos,target,offset,length);return length;
    }
    @Override public synchronized long getSize(){return clip==null?-1:clip.length;}
    @Override public synchronized void close(){if(clip!=null){Arrays.fill(clip,(byte)0);clip=null;}}
  }
}
