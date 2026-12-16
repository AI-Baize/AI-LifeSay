package org.aibaize.lifesay;

import android.app.*;
import android.content.*;
import android.content.res.AssetFileDescriptor;
import android.media.*;
import android.media.audiofx.LoudnessEnhancer;
import android.media.session.MediaSession;
import android.os.*;
import org.json.*;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.util.*;

public class ListeningService extends Service {
    private static final String BASE = "public/course-package/formal-v1.1/";
    private static final String CHANNEL = "listening_playback";
    private static final int NOTICE = 966;
    private static volatile JSONObject snapshot = new JSONObject();
    private static volatile boolean active;
    private static ListeningService instance; // Main looper only.
    private static volatile String childQuietToken;
    static boolean childQuiet() {return childQuietToken!=null;}
    static void setChildQuiet(String token, boolean active) {
        if (active) {
            childQuietToken=token;
            // Stopping rather than pausing prevents auto-resume on audio focus.
            if (instance!=null && busy()) instance.end("idle");
        } else if(token.equals(childQuietToken)) childQuietToken=null;
    }
    private String manualCache;
    private int requestedStartMs;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final List<Track> queue = new ArrayList<>();
    private final AudioAttributes audio = new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
    private MediaPlayer player;
    private MediaDataSource scheduledSource;
    private LoudnessEnhancer enhancer;
    private boolean resumeAfterFocus;
    private MediaSession session;
    private AudioManager manager;
    private AudioFocusRequest focusRequest;
    private final AudioManager.OnAudioFocusChangeListener focusListener = change -> {
        handler.post(() -> {
            if (change == AudioManager.AUDIOFOCUS_GAIN) {
                if (resumeAfterFocus) { resumeAfterFocus=false; resume(); }
            } else if (change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
                if (active && !this.paused) { pause(); resumeAfterFocus=true; }
            } else if (change == AudioManager.AUDIOFOCUS_LOSS) {
                resumeAfterFocus=false;
                pause();
            }
        });
    };
    private PowerManager.WakeLock wake;
    private int cursor;
    private int roundsRemaining = 1;
    private boolean repeatQueue, manualPlayback;
    private long scheduledAt;
    private boolean paused, prepared, seeking;
    private long gapUntil, remainingGap;
    private String kind, identity;
    private final Runnable nextTrack = this::advance;

    private static final class Track {
        final String asset, title, audioCache;
        final int cacheScene;
        final int scene, line, gap;
        final float speed;
        Track(String asset,String title,int scene,int line,int gap,float speed) {
            this(asset,title,scene,line,gap,speed,null,-1);
        }
        Track(String asset,String title,int scene,int line,int gap,float speed,String audioCache,int cacheScene) {
            this.asset=asset; this.title=title; this.scene=scene; this.line=line; this.gap=gap; this.speed=speed;
            this.audioCache=audioCache; this.cacheScene=cacheScene;
        }
    }

    static Intent playIntent(Context c, JSONArray scenes, String kind, int scene, int line) {
        return new Intent(c,ListeningService.class).setAction("play")
            .putExtra("scenes",scenes==null ? "[]" : scenes.toString()).putExtra("kind",kind)
            .putExtra("scene",scene).putExtra("line",line);
    }
    static JSONObject state() {
        ListeningService service=instance;
        try {
            JSONObject result=new JSONObject(snapshot.toString());
            if (service!=null && service.prepared && service.player!=null) result.put("positionMs",service.player.getCurrentPosition());
            return result;
        } catch (Exception ignored) { return snapshot; }
    }
    static boolean busy() { return active; }

    private static JSONObject readCatalog(Context c) throws Exception {
        try (InputStream input = c.getAssets().open(BASE+"learning-index.json");
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            for (int count; (count=input.read(buffer))!=-1;) output.write(buffer,0,count);
            return new JSONObject(output.toString("UTF-8"));
        }
    }

    static JSONArray readIndex(Context c) throws Exception { return readCatalog(c).getJSONArray("listening_programs"); }

    private void load(JSONArray scenes,String kind,JSONObject audioCaches,boolean manual) throws Exception {
        boolean needsBundled=false;
        for(int i=0;i<scenes.length();i++) if(!audioCaches.has(scenes.getString(i))) needsBundled=true;
        JSONObject catalog=needsBundled ? readCatalog(this) : new JSONObject();
        JSONArray programs=catalog.optJSONArray("listening_programs");
        if (programs==null) programs=new JSONArray();
        JSONArray sceneRows=catalog.optJSONArray("scenes");
        Map<String,String> titles=new HashMap<>();
        if (sceneRows!=null) for (int i=0;i<sceneRows.length();i++) {
            JSONObject row=sceneRows.optJSONObject(i);
            if (row!=null && !row.optString("title").isEmpty()) titles.put(row.optString("scene_id"),row.optString("title"));
        }
        Map<String,JSONObject> available = new HashMap<>();
        for (int i=0;i<programs.length();i++) {
            JSONObject p = programs.getJSONObject(i);
            if (kind.equals(p.optString("kind"))) available.put(p.getString("scene_id"),p);
        }
        if (scenes.length()==0) throw new IllegalArgumentException();
        for (int scene=0;scene<scenes.length();scene++) {
            String id=scenes.getString(scene);
            JSONObject cached=audioCaches.optJSONObject(id);
            if(cached!=null) {
                String token=cached.getString("cache");
                int slot=cached.getInt("scene");
                int lines=ScheduledAudio.lines(this,token,slot);
                for(int line=0;line<lines;line++)
                    queue.add(new Track(null,cached.optString("title","场景 "+(scene+1)),scene,line,line==lines-1 ? 1200 : 300,manual ? (float)cached.optDouble("speed",.9) : .9f,token,slot));
                continue;
            }
            JSONObject program = available.get(id);
            if (program == null) throw new IllegalArgumentException();
            boolean bedtime = "SC-C01-009".equals(program.optString("scene_id"));
            float rate = "melodic_rhyme".equals(program.optString("audio_mode")) ? 1f : bedtime ? .8f : .9f;
            String title="story".equals(kind) ? program.optString("title",titles.getOrDefault(id,"场景 "+(scene+1))) :
                titles.getOrDefault(id,program.optString("title","场景 "+(scene+1)));
            if ("rhyme".equals(kind)) title=title.replace("熏听韵律","音乐").replace("韵律","音乐");
            if ("听自制睡前小故事".equals(title) || "听睡前小故事".equals(title) || "听看昼夜故事".equals(title)) title=title.substring(1);
            JSONArray lines = program.getJSONArray("lines");
            for (int line=0;line<lines.length();line++) {
                JSONObject item = lines.getJSONObject(line);
                String asset = item.getString("audio_asset");
                if (!asset.startsWith("audio/") || asset.contains("..")) throw new IllegalArgumentException();
                // Leave headroom for preparation and the silence inside recorded clips.
                int gap = line==lines.length()-1 ? 1200 : 300;
                queue.add(new Track(asset,title,scene,line,gap,rate));
            }
        }
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public void onCreate() {
        super.onCreate();
        instance=this;
        manager = getSystemService(AudioManager.class);
        wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"AI-LifeSay:Listening");
        session = new MediaSession(this,"Listening");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPause() { resumeAfterFocus=false; pause(); }
            @Override public void onPlay() { resume(); }
            @Override public void onStop() { end("idle"); }
            @Override public void onSkipToNext() { skip(1); }
            @Override public void onSkipToPrevious() { skip(-1); }
        },handler);
        if (Build.VERSION.SDK_INT>=26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL,"听一听",NotificationManager.IMPORTANCE_LOW);
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
    }

    @Override public int onStartCommand(Intent intent,int flags,int startId) {
        if (intent==null || intent.getAction()==null) { stopSelf(); return START_NOT_STICKY; }
        switch (intent.getAction()) {
            case "pause": resumeAfterFocus=false; pause(); break;
            case "resume": resume(); break;
            case "stop": end("idle"); break;
            case "seek":
                seek(intent.getIntExtra("scene",0),intent.getIntExtra("line",0),intent.getIntExtra("positionMs",0)); break;
            case "previous": skip(-1); break;
            case "next": skip(1); break;
            case "play":
                if(childQuiet()){
                    // A start requested just before quiet can still be queued by Android.
                    // Satisfy the foreground-service contract and terminate without audio.
                    startForeground(NOTICE,notification("阅读期间不播放"));
                    long suppressedAt=intent.getLongExtra("scheduledAt",0);
                    if(suppressedAt>0) ListeningAlarms.playbackResult(this,suppressedAt,"missed");
                    end("idle");break;
                }
                if (scheduledAt>0) ListeningAlarms.playbackResult(this,scheduledAt,"failed");
                reset();
                manualCache=intent.getStringExtra("manualCache");
                requestedStartMs=Math.max(0,intent.getIntExtra("positionMs",0));
                scheduledAt=intent.getLongExtra("scheduledAt",0);
                roundsRemaining=Math.max(1,Math.min(10,intent.getIntExtra("playCount",1)));
                kind=intent.getStringExtra("kind");
                manualPlayback=intent.getBooleanExtra("manualPlayback",false);
                repeatQueue=manualPlayback && intent.getBooleanExtra("repeatQueue",true)
                    && ("immersion".equals(kind) || "rhyme".equals(kind) || "story".equals(kind));
                identity=intent.getStringExtra("scenes");

                paused=false;
                active=true;
                session.setActive(true);
                try {
                    startForeground(NOTICE,notification("正在准备音频"));
                    String caches=intent.getStringExtra("audioCaches");
                    load(new JSONArray(identity),kind,caches==null ? new JSONObject() : new JSONObject(caches),manualCache!=null);
                    int scene=intent.getIntExtra("scene",0), line=intent.getIntExtra("line",0);
                    for (int i=0;i<queue.size();i++) {
                        Track t=queue.get(i);
                        if (t.scene==scene && t.line==line) { cursor=i; break; }
                    }
                    if (queue.isEmpty() || !takeFocus()) { end("error"); break; }
                    keepAwake();
                    startTrack();
                } catch (Exception error) { android.util.Log.e("LifeSayAlarm","Unable to prepare listening",error); end("error"); }
                break;
            default: end("idle");
        }
        return START_NOT_STICKY;
    }

    private boolean takeFocus() {
        if (Build.VERSION.SDK_INT>=26) {
            if (focusRequest==null) focusRequest=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(audio).setOnAudioFocusChangeListener(focusListener,handler)
                .setWillPauseWhenDucked(true).build();
            return manager.requestAudioFocus(focusRequest)==AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        }
        return manager.requestAudioFocus(focusListener,AudioManager.STREAM_MUSIC,AudioManager.AUDIOFOCUS_GAIN)
            ==AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
    }

    private void keepAwake() { if (!wake.isHeld()) wake.acquire(3*60*60*1000L); }
    private void releaseWake() { if (wake.isHeld()) wake.release(); }

    private void startTrack() {
        if (!paused) keepAwake();
        Track track=queue.get(cursor);
        MediaPlayer next=new MediaPlayer();
        player=next;
        prepared=false;
        try {
            next.setAudioAttributes(audio);
            try {
                enhancer = new LoudnessEnhancer(next.getAudioSessionId());
                enhancer.setTargetGain(954); // Previous +3.52 dB plus +6.02 dB (2x input amplitude; platform compresses peaks).
                enhancer.setEnabled(true);
            } catch (RuntimeException ignored) {
                if (enhancer != null) { enhancer.release(); enhancer=null; }
            }
            if (track.audioCache!=null) {
                scheduledSource=ScheduledAudio.source(this,track.audioCache,track.cacheScene,track.line);
                next.setDataSource(scheduledSource);
            } else {
                try (AssetFileDescriptor fd=getAssets().openFd(BASE+track.asset)) {
                    next.setDataSource(fd.getFileDescriptor(),fd.getStartOffset(),fd.getLength());
                }
            }
            next.setOnPreparedListener(p -> {
                if (p!=player) return;
                prepared=true;
                int offset=requestedStartMs; requestedStartMs=0;
                if (offset>0) {
                    seeking=true;
                    p.setOnSeekCompleteListener(value->{ if(value==player) {seeking=false;if(!paused) playPrepared();} });
                    p.seekTo(Math.min(offset,Math.max(0,p.getDuration()-1)));
                } else if (!paused) playPrepared();
            });
            next.setOnErrorListener((p,a,b)-> { if (p==player) end("error"); return true; });
            next.setOnCompletionListener(p -> {
                if (p!=player) return;
                releasePlayer();
                if (cursor==queue.size()-1) {
                    if (!repeatQueue && --roundsRemaining<=0) { end("complete"); return; }
                    cursor=queue.size()-1;
                }
                remainingGap=track.gap;
                if (!paused) scheduleGap();
            });
            next.prepareAsync();
            update(paused ? "paused" : "playing");
        } catch (Exception error) { end("error"); }
    }

    private void playPrepared() {
        try {
            player.setPlaybackParams(player.getPlaybackParams().setSpeed(queue.get(cursor).speed));
            player.start();
            if (scheduledAt>0) {
                ListeningAlarms.playbackResult(this,scheduledAt,"played");
                scheduledAt=0;
            }
        } catch (RuntimeException error) { end("error"); }
    }

    private void scheduleGap() {
        gapUntil=SystemClock.elapsedRealtime()+remainingGap;
        handler.postDelayed(nextTrack,remainingGap);
    }

    private void advance() {
        gapUntil=remainingGap=0;
        if (!active || paused) return;
        cursor=(cursor+1)%queue.size();
        startTrack();
    }

    private void seek(int scene,int line,int positionMs) {
        if (!active) return;
        for (int i=0;i<queue.size();i++) {
            Track track=queue.get(i);
            if (track.scene!=scene || track.line!=line) continue;
            handler.removeCallbacks(nextTrack);
            gapUntil=remainingGap=0;
            releasePlayer();
            cursor=i;
            requestedStartMs=Math.max(0,positionMs);
            startTrack();
            return;
        }
    }

    private int skipTarget(int direction) {
        // Only manual repeating queues wrap. Scheduled rounds still advance naturally.
        return ListeningSceneNavigation.target(queue.size(),cursor,direction,repeatQueue,i->queue.get(i).scene);
    }

    private void skip(int direction) {
        if (!active) return;
        int target=skipTarget(direction);
        if (target<0) return;
        // A deliberate skip is also a request to hear the selected track.
        // Do not leave it silently prepared if the user skipped while paused.
        if (paused && !takeFocus()) return;
        resumeAfterFocus=false;
        paused=false;
        keepAwake();
        handler.removeCallbacks(nextTrack);
        gapUntil=remainingGap=0;
        releasePlayer();
        cursor=target;
        startTrack();
    }

    private void pause() {
        if (!active || paused) return;
        paused=true;
        if (prepared && !seeking && player!=null) player.pause();
        if (gapUntil!=0) remainingGap=Math.max(0,gapUntil-SystemClock.elapsedRealtime());
        gapUntil=0;
        handler.removeCallbacks(nextTrack);
        releaseWake();
        update("paused");
    }

    private void resume() {
        if (!active || !paused || !takeFocus()) return;
        paused=false;
        keepAwake();
        if (prepared && !seeking && player!=null) playPrepared();
        else if (player==null) scheduleGap();
        if (active) update("playing");
    }

    private Notification notification(String title) {
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),
            PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        String action=paused ? "resume" : "pause";
        PendingIntent control=PendingIntent.getService(this,1,new Intent(this,ListeningService.class).setAction(action),
            PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder builder=Build.VERSION.SDK_INT>=26 ? new Notification.Builder(this,CHANNEL) : new Notification.Builder(this);
        PendingIntent previous=PendingIntent.getService(this,2,new Intent(this,ListeningService.class).setAction("previous"),
            PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent next=PendingIntent.getService(this,3,new Intent(this,ListeningService.class).setAction("next"),
            PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        boolean canPrevious=skipTarget(-1)>=0, canNext=skipTarget(1)>=0;
        builder.setSmallIcon(android.R.drawable.ic_media_play).setContentTitle(title)
            .setContentIntent(open).setOnlyAlertOnce(true).setOngoing(!paused);
        if (canPrevious) builder.addAction(android.R.drawable.ic_media_previous,"上一场景",previous);
        builder.addAction(paused ? android.R.drawable.ic_media_play : android.R.drawable.ic_media_pause,
            paused ? "继续" : "暂停",control);
        if (canNext) builder.addAction(android.R.drawable.ic_media_next,"下一场景",next);
        int[] actions=new int[(canPrevious ? 1 : 0)+(canNext ? 1 : 0)+1];
        for (int i=0;i<actions.length;i++) actions[i]=i;
        return builder.setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken())
            .setShowActionsInCompactView(actions)).build();
    }

    private void update(String status) {
        Track t=queue.isEmpty() ? null : queue.get(cursor);
        JSONObject state=new JSONObject();
        try {
            state.put("status",status).put("kind",kind).put("identity",identity)
                .put("manual",manualPlayback).put("scene",t==null?0:t.scene).put("line",t==null?0:t.line);
        } catch (JSONException ignored) {}
        snapshot=state;
        if (active && t!=null) {
            int value=paused ? android.media.session.PlaybackState.STATE_PAUSED : android.media.session.PlaybackState.STATE_PLAYING;
            long actions=android.media.session.PlaybackState.ACTION_PLAY_PAUSE|android.media.session.PlaybackState.ACTION_PLAY|
                android.media.session.PlaybackState.ACTION_PAUSE|android.media.session.PlaybackState.ACTION_STOP;
            if (skipTarget(-1)>=0) actions|=android.media.session.PlaybackState.ACTION_SKIP_TO_PREVIOUS;
            if (skipTarget(1)>=0) actions|=android.media.session.PlaybackState.ACTION_SKIP_TO_NEXT;
            session.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE,t.title)
                .putString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE,t.title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST,"AI LifeSay")
                .putLong(MediaMetadata.METADATA_KEY_TRACK_NUMBER,t.scene+1).build());
            session.setPlaybackState(new android.media.session.PlaybackState.Builder()
                .setState(value,android.media.session.PlaybackState.PLAYBACK_POSITION_UNKNOWN,paused?0:1)
                .setActions(actions).build());
            getSystemService(NotificationManager.class).notify(NOTICE,notification(t.title));
        }
    }

    private void releasePlayer() {
        if (enhancer!=null) { enhancer.release(); enhancer=null; }
        MediaPlayer old=player;
        player=null;
        if (old!=null) {
            if (prepared) {
                try { old.stop(); } catch (IllegalStateException ignored) {}
            }
            old.release();
        }
        if (scheduledSource!=null) {
            try { scheduledSource.close(); } catch (java.io.IOException ignored) {}
            scheduledSource=null;
        }
        prepared=false;
        seeking=false;
    }

    private void reset() {
        handler.removeCallbacks(nextTrack);
        resumeAfterFocus=false;
        releasePlayer();
        releaseWake();
        if (manualCache!=null) {
            final String old=manualCache;manualCache=null;
            new Thread(()->ScheduledAudio.discard(this,old),"manual-audio-cleanup").start();
        }
        requestedStartMs=0;
        queue.clear();
        cursor=0;
        roundsRemaining=1;
        repeatQueue=false;
        remainingGap=gapUntil=0;
    }

    private void end(String status) {
        if (scheduledAt>0) {
            ListeningAlarms.playbackResult(this,scheduledAt,"failed");
            scheduledAt=0;
        }
        active=false;
        update(status);
        reset();
        if (Build.VERSION.SDK_INT>=26 && focusRequest!=null) manager.abandonAudioFocusRequest(focusRequest);
        else manager.abandonAudioFocus(focusListener);
        session.setActive(false);
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override public void onDestroy() {
        if (active) update("idle");
        active=false;
        reset();
        if (Build.VERSION.SDK_INT>=26 && focusRequest!=null) manager.abandonAudioFocusRequest(focusRequest);
        else manager.abandonAudioFocus(focusListener);
        instance=null;
        session.release();
        super.onDestroy();
    }
}
