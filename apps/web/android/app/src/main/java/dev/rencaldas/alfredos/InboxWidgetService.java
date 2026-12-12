package dev.rencaldas.alfredos;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.text.format.DateUtils;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/** Entrega as linhas da lista do widget Caixa de entrada. */
public class InboxWidgetService extends RemoteViewsService {
    /** Só rotas que o app conhece: uma mensagem ou uma caixa (com o filtro de não lidas). */
    private static final Pattern SAFE_LINK = Pattern.compile("^(m/[\\w%-]+|caixa(/[a-z-]+)?(\\?filtro=nao-lidas)?)$");

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new Factory(getApplicationContext());
    }

    private static final class Item {
        final String id;
        final String bot;
        final String title;
        final long at;
        final String link;

        Item(String id, String bot, String title, long at, String link) {
            this.id = id;
            this.bot = bot;
            this.title = title;
            this.at = at;
            this.link = link;
        }
    }

    private static final class Factory implements RemoteViewsFactory {
        private final Context context;
        private final List<Item> items = new ArrayList<>();

        Factory(Context context) {
            this.context = context;
        }

        @Override
        public void onCreate() {}

        @Override
        public void onDataSetChanged() {
            items.clear();
            JSONObject snapshot = WidgetStore.snapshot(context);
            JSONArray list = snapshot != null ? snapshot.optJSONArray("items") : null;
            if (list == null) return;
            for (int i = 0; i < list.length(); i++) {
                JSONObject item = list.optJSONObject(i);
                if (item == null) continue;
                long at;
                try {
                    at = Instant.parse(item.optString("at")).toEpochMilli();
                } catch (Exception invalid) {
                    at = 0;
                }
                String id = item.optString("id");
                String link = item.optString("link", "");
                if (!SAFE_LINK.matcher(link).matches()) link = "m/" + Uri.encode(id);
                items.add(new Item(id, item.optString("bot"), item.optString("title"), at, link));
            }
        }

        @Override
        public void onDestroy() {
            items.clear();
        }

        @Override
        public int getCount() {
            return items.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.widget_inbox_item);
            if (position < 0 || position >= items.size()) return row;
            Item item = items.get(position);
            row.setTextViewText(R.id.item_title, item.title);
            String when = item.at > 0
                ? DateUtils.getRelativeTimeSpanString(item.at, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS).toString()
                : "";
            row.setTextViewText(R.id.item_meta, when.isEmpty() ? Widgets.label(item.bot) : Widgets.label(item.bot) + " · " + when);
            row.setInt(R.id.item_badge, "setBackgroundResource", Widgets.badge(item.bot));
            row.setImageViewResource(R.id.item_badge, Widgets.icon(item.bot));
            row.setOnClickFillInIntent(R.id.item_root, new Intent().setData(Uri.parse("alfredos://" + item.link)));
            return row;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position < items.size() ? items.get(position).id.hashCode() : position;
        }

        @Override
        public boolean hasStableIds() {
            return true;
        }
    }
}
