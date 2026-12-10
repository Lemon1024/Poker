package org.rivernotes.poker;

import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.webkit.JavascriptInterface;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.Iterator;
import java.util.Map;
import java.util.UUID;

/** Keep list pages small even when a saved analysis contains over a thousand rows. */
public final class HistoryStore extends SQLiteOpenHelper {
    private final SharedPreferences oldRanges, checkpoints, profile, restore;
    private final Context app;
    private volatile boolean fullPage;
    void allowRestore(boolean allowed) { fullPage = allowed; }
    private static final String AVATAR = "river-notes.player-avatar.v1";
    HistoryStore(Context context) {
        super(context, "equity-history.db", null, 2);
        app = context;
        restore = app.getSharedPreferences("restore-journal-v1", Context.MODE_PRIVATE);
        profile = context.getSharedPreferences("player-profile-v1", Context.MODE_PRIVATE);
        oldRanges = context.getSharedPreferences("opponent-ranges-v1", Context.MODE_PRIVATE);
        checkpoints = context.getSharedPreferences("strategy-checkpoint-v1", Context.MODE_PRIVATE);
    }

    // WebView localStorage may still be buffered when the process is stopped.
    @JavascriptInterface public synchronized String readAvatar() {
        return profile.getString(AVATAR, null);
    }

    @JavascriptInterface public synchronized boolean writeAvatar(String id) {
        if (id == null || !id.matches("hero|ace|heart|spade|club|diamond|star|crown|moon")) return false;
        String previous = readAvatar();
        if (profile.edit().putString(AVATAR, id).commit()) return true;
        // Even a failed commit can update the in-memory preference map.
        profile.edit().putString(AVATAR, previous).commit();
        return false;
    }

    @JavascriptInterface public String readActiveCheckpoint() {
        return checkpoints.getString("active", null);
    }

    @JavascriptInterface public boolean writeActiveCheckpoint(String value) {
        if (value == null) return false;
        return checkpoints.edit().putString("active", value).commit();
    }

    @JavascriptInterface public String readCheckpointLibrary() {
        return checkpoints.getString("library", null);
    }

    @JavascriptInterface public boolean writeCheckpointState(String active, String library) {
        if (active == null || library == null) return false;
        return checkpoints.edit().putString("active", active).putString("library", library).commit();
    }

    @JavascriptInterface public String appVersion() {
        try { return app.getPackageManager().getPackageInfo(app.getPackageName(), 0).versionName; }
        catch (android.content.pm.PackageManager.NameNotFoundException e) { throw new IllegalStateException(e); }
    }

    // Inspect without creating a database or invoking the legacy upgrade during preview.
    @JavascriptInterface public int historyVersion() {
        java.io.File file = app.getDatabasePath("equity-history.db");
        if (!file.exists()) return 0;
        try (SQLiteDatabase db = SQLiteDatabase.openDatabase(file.getPath(), null, SQLiteDatabase.OPEN_READONLY)) {
            return db.getVersion();
        }
    }
    @JavascriptInterface public String legacyRanges() { return new JSONObject(oldRanges.getAll()).toString(); }

    @JavascriptInterface public String restorePending() { return restore.getString("pending", ""); }
    @JavascriptInterface public synchronized boolean setRestoreId(String id) {
        if (!fullPage || id == null || !(id.isEmpty() || id.matches("[a-f0-9-]{36}"))) return false;
        return restore.edit().putString("pending", id).commit();
    }
    private static String nullable(JSONObject data, String key) throws JSONException {
        return data.isNull(key) ? null : data.getString(key);
    }

    // The JS journal includes the old SQLite rows and exact preference strings.
    // If either commit fails, the journal stays live until compensated and verified.
    @JavascriptInterface public synchronized boolean replaceSnapshot(String payload) {
        if (!fullPage || restorePending().isEmpty() || payload == null) return false;
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            JSONObject data = new JSONObject(payload), ranges = data.getJSONObject("ranges");
            JSONArray records = data.getJSONArray("history");
            String avatar = nullable(data, "avatar");
            if (avatar != null && !avatar.matches("hero|ace|heart|spade|club|diamond|star|crown|moon")) return false;
            db.delete("hands", null, null);
            db.delete("ranges", null, null);
            for (int i=records.length()-1;i>=0;i--)
                db.insertOrThrow("hands", null, values(records.getJSONObject(i)));
            for (Iterator<String> it=ranges.keys();it.hasNext();) {
                String k=it.next();
                db.execSQL("INSERT INTO ranges VALUES (?,?)", new Object[]{k,ranges.getString(k)});
            }
            if (!checkpoints.edit().putString("active", nullable(data,"active"))
                    .putString("library", nullable(data,"library")).commit()) return false;
            if (!profile.edit().putString(AVATAR, avatar).commit()) return false;
            db.setTransactionSuccessful();
            return true;
        } catch (RuntimeException | JSONException e) { return false; }
        finally { db.endTransaction(); }
    }

    private void createRanges(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE ranges (name TEXT PRIMARY KEY, value TEXT NOT NULL)");
        for (Map.Entry<String,?> e : oldRanges.getAll().entrySet())
            db.execSQL("INSERT INTO ranges VALUES (?,?)", new Object[]{e.getKey(), e.getValue()});
    }

    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE hands (id INTEGER PRIMARY KEY, record TEXT NOT NULL, uid TEXT UNIQUE, summary TEXT, search TEXT)");
        createRanges(db);
    }

    @Override public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        db.execSQL("ALTER TABLE hands ADD COLUMN uid TEXT");
        db.execSQL("ALTER TABLE hands ADD COLUMN summary TEXT");
        db.execSQL("ALTER TABLE hands ADD COLUMN search TEXT");
        db.execSQL("CREATE UNIQUE INDEX hands_uid ON hands(uid)");
        createRanges(db);
        try (Cursor rows=db.rawQuery("SELECT id FROM hands ORDER BY id", null)) {
            while (rows.moveToNext()) {
                String id=rows.getString(0);
                JSONObject record=new JSONObject(readPayload(db,"id",id));
                db.update("hands", values(record), "id=?", new String[]{id});
            }
        } catch (JSONException e) { throw new IllegalStateException("Invalid existing hand",e); }
    }

    private static ContentValues values(JSONObject record) throws JSONException {
        JSONObject req=record.getJSONObject("request"), result=record.getJSONObject("result");
        String uid=record.optString("id","");
        if (uid.isEmpty()) {uid=UUID.randomUUID().toString(); record.put("id",uid);}
        String name=record.optString("name",""), note=record.optString("note","");
        JSONObject cards=new JSONObject().put("mode",req.getString("mode")).put("hero",req.getJSONArray("hero"));
        String other="fixed".equals(req.getString("mode"))?"villain":"board";
        cards.put(other,req.getJSONArray(other));
        JSONObject summary=new JSONObject().put("id",uid).put("time",record.getString("time")).put("name",name)
                .put("note",note).put("request",cards).put("result",new JSONObject().put("equity",result.getDouble("equity")));
        ContentValues row=new ContentValues();
        row.put("record",record.toString());row.put("uid",uid);row.put("summary",summary.toString());
        row.put("search", searchable(summary));
        return row;
    }

    private static String searchable(JSONObject summary) throws JSONException {
        JSONObject cards=summary.getJSONObject("request");
        String other="fixed".equals(cards.getString("mode"))?"villain":"board";
        return summary.getString("name")+" "+summary.getString("note")+" "+cards.getJSONArray("hero").join(" ").replace("\"","")+
                " "+cards.getJSONArray(other).join(" ").replace("\"","");
    }

    private JSONObject summary(String uid) throws JSONException {
        try (Cursor c=getReadableDatabase().rawQuery("SELECT summary FROM hands WHERE uid=?",new String[]{uid})) {
            if (!c.moveToFirst()) throw new IllegalArgumentException("Unknown hand");
            return new JSONObject(c.getString(0));
        }
    }

    // CursorWindow capacity is device-specific. Reading bounded pieces also handles old large records.
    private static String readPayload(SQLiteDatabase db,String field,String id) {
        StringBuilder content=new StringBuilder();
        for (int offset=1;;offset+=65536) {
            try (Cursor c=db.rawQuery("SELECT substr(record,?,65536) FROM hands WHERE "+field+"=?",new String[]{String.valueOf(offset),id})) {
                if (!c.moveToFirst()) throw new IllegalArgumentException("Unknown hand");
                String piece=c.getString(0); content.append(piece);
                if (piece.codePointCount(0,piece.length())<65536) return content.toString();
            }
        }
    }
    @JavascriptInterface public String getRecord(String uid) {
        try {
            JSONObject meta=summary(uid);
            return new JSONObject(readPayload(getReadableDatabase(),"uid",uid)).put("name",meta.getString("name"))
                    .put("note",meta.getString("note")).toString();
        } catch (JSONException e) {throw new IllegalStateException(e);}
    }
    @JavascriptInterface public String readRanges() {
        JSONObject result=new JSONObject();
        try (Cursor c=getReadableDatabase().rawQuery("SELECT name,value FROM ranges",null)) {
            while (c.moveToNext()) result.put(c.getString(0),c.getString(1));
        } catch (JSONException e) { throw new IllegalStateException(e); }
        return result.toString();
    }
    @JavascriptInterface public boolean saveRange(String name,String text) {
        try {getWritableDatabase().execSQL("INSERT OR REPLACE INTO ranges VALUES (?,?)", new Object[]{name,text});return true;}
        catch (RuntimeException e) {return false;}
    }
    @JavascriptInterface public boolean append(String record) {
        try {getWritableDatabase().insertOrThrow("hands",null,values(new JSONObject(record)));return true;}
        catch (JSONException | RuntimeException e) {return false;}
    }
    @JavascriptInterface public boolean annotate(String uid,String name,String note) {
        try {
            JSONObject meta=summary(uid).put("name",name).put("note",note);
            ContentValues row=new ContentValues();
            row.put("summary",meta.toString());row.put("search",searchable(meta));
            return getWritableDatabase().update("hands",row,"uid=?",new String[]{uid})==1;
        } catch (JSONException | RuntimeException e) {return false;}
    }
    @JavascriptInterface public boolean remove(String uid) {
        return getWritableDatabase().delete("hands","uid=?",new String[]{uid})==1;
    }
    @JavascriptInterface public String page(String query,int offset,int limit) {
        JSONArray rows=new JSONArray(); int total;
        SQLiteDatabase db=getReadableDatabase();
        String where=" FROM hands WHERE instr(lower(search),lower(?))>0 OR ?=''";
        try (Cursor c=db.rawQuery("SELECT count(*)"+where,new String[]{query,query})) {
            c.moveToFirst();total=c.getInt(0);
        }
        try (Cursor c=db.rawQuery("SELECT summary"+where+" ORDER BY id DESC LIMIT ? OFFSET ?",
                new String[]{query,query,""+Math.max(1,Math.min(100,limit)),""+Math.max(0,offset)})) {
            while (c.moveToNext()) rows.put(new JSONObject(c.getString(0)));
            return new JSONObject().put("total",total).put("records",rows).toString();
        } catch (JSONException e) {throw new IllegalStateException(e);}
    }
    @JavascriptInterface public boolean merge(String entries,String namedRanges) {
        SQLiteDatabase db=getWritableDatabase();
        db.beginTransaction();
        try {
            JSONArray records=new JSONArray(entries);
            for (int i=records.length()-1;i>=0;i--) {
                ContentValues row=values(records.getJSONObject(i));
                db.insertOrThrow("hands",null,row);
            }
            JSONObject named=new JSONObject(namedRanges);
            for (Iterator<String> i=named.keys();i.hasNext();) {
                String k=i.next();db.execSQL("INSERT INTO ranges VALUES (?,?)",new Object[]{k,named.getString(k)});
            }
            db.setTransactionSuccessful();return true;
        } catch (JSONException | RuntimeException e) {return false;}
        finally {db.endTransaction();}
    }
    // Legacy callers use this entry point. The current UI reads only page summaries.
    @JavascriptInterface public String read() {
        SQLiteDatabase db=getReadableDatabase();
        StringBuilder records=new StringBuilder("[");
        try (Cursor c=db.rawQuery("SELECT uid FROM hands ORDER BY id DESC",null)) {
            while(c.moveToNext()) {if(records.length()>1)records.append(',');records.append(getRecord(c.getString(0)));}
        }
        return records.append(']').toString();
    }
}
