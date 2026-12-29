package org.aibaize.lifesay.standalone;
import android.app.*;
import android.content.*;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.media.MediaMetadata;
import android.os.Build;

/** Foreground notification/control for verified in-process media only; no keys or plaintext IPC. */
public final class StandaloneMediaForegroundService extends Service {
 interface Controller {String title();boolean playing();void pauseOrResume();void skipScene(int delta);void stop();}
 private static final String CHANNEL="lifesay_formal_media";
 private static final int NOTICE=967;
 private static Controller controller; // main looper only
 private static StandaloneMediaForegroundService instance;
 private MediaSession session;
 static void attach(Context c,Controller o){
   controller=o;
   if(instance!=null){instance.refresh();return;}
   Intent i=new Intent(c,StandaloneMediaForegroundService.class).setAction("start");
   if(Build.VERSION.SDK_INT>=26)c.startForegroundService(i);else c.startService(i);
 }
 static void update(){if(instance!=null)instance.refresh();}
 static void detach(Context c,Controller o){if(controller==o){controller=null;c.stopService(new Intent(c,StandaloneMediaForegroundService.class));}}
 @Override public android.os.IBinder onBind(Intent i){return null;}
 @Override public void onCreate(){
   super.onCreate();instance=this;
   if(Build.VERSION.SDK_INT>=26){NotificationManager n=getSystemService(NotificationManager.class);n.createNotificationChannel(new NotificationChannel(CHANNEL,"课程音乐与故事",NotificationManager.IMPORTANCE_LOW));}
   session=new MediaSession(this,"LifeSayFormalMedia");session.setCallback(new MediaSession.Callback(){
      @Override public void onPlay(){if(controller!=null&&!controller.playing())controller.pauseOrResume();}
      @Override public void onPause(){if(controller!=null&&controller.playing())controller.pauseOrResume();}
      @Override public void onSkipToPrevious(){if(controller!=null)controller.skipScene(-1);}
      @Override public void onSkipToNext(){if(controller!=null)controller.skipScene(1);}
      @Override public void onStop(){if(controller!=null)controller.stop();}
   });session.setActive(true);
 }
 @Override public int onStartCommand(Intent intent,int flags,int startId){
   startForeground(NOTICE,notification());
   if(controller==null){stopSelf();return START_NOT_STICKY;}
   String action=intent==null?null:intent.getAction();
   if("previous".equals(action))controller.skipScene(-1);
   else if("next".equals(action))controller.skipScene(1);
   else if("toggle".equals(action))controller.pauseOrResume();
   else if("stop".equals(action))controller.stop();
   refresh();return START_NOT_STICKY;
 }
 private PendingIntent action(String action,int id){
   return PendingIntent.getService(this,id,new Intent(this,StandaloneMediaForegroundService.class).setAction(action),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
 }
 private Notification notification(){
   Controller c=controller;boolean playing=c!=null&&c.playing();String title=c==null?"正在准备课程音频":c.title();
   Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(this,CHANNEL):new Notification.Builder(this);
   Intent launch=getPackageManager().getLaunchIntentForPackage(getPackageName());
   if(launch!=null)b.setContentIntent(PendingIntent.getActivity(this,970,launch,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT));
   b.setSmallIcon(android.R.drawable.ic_media_play).setContentTitle(title).setContentText("AI LifeSay · 听一听")
    .setOnlyAlertOnce(true).setOngoing(playing)
    .addAction(android.R.drawable.ic_media_previous,"上一场景",action("previous",971))
    .addAction(playing?android.R.drawable.ic_media_pause:android.R.drawable.ic_media_play,playing?"暂停":"播放",action("toggle",972))
    .addAction(android.R.drawable.ic_media_next,"下一场景",action("next",973))
    .addAction(android.R.drawable.ic_menu_close_clear_cancel,"停止",action("stop",974));
   if(session!=null)b.setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0,1,2));
   return b.build();
 }
 private void refresh(){
   if(controller==null){stopSelf();return;}
   if(session!=null){
    session.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE,controller.title()).build());
    session.setPlaybackState(new PlaybackState.Builder().setState(controller.playing()?PlaybackState.STATE_PLAYING:PlaybackState.STATE_PAUSED,PlaybackState.PLAYBACK_POSITION_UNKNOWN,controller.playing()?1f:0f)
      .setActions(PlaybackState.ACTION_PLAY|PlaybackState.ACTION_PAUSE|PlaybackState.ACTION_PLAY_PAUSE|PlaybackState.ACTION_SKIP_TO_NEXT|PlaybackState.ACTION_SKIP_TO_PREVIOUS|PlaybackState.ACTION_STOP).build());
   }
   getSystemService(NotificationManager.class).notify(NOTICE,notification());
 }
 @Override public void onDestroy(){instance=null;Controller c=controller;controller=null;if(c!=null)c.stop();if(session!=null){session.setActive(false);session.release();session=null;}stopForeground(true);super.onDestroy();}
}
