# Supabase セットアップガイド

## 1. Supabaseプロジェクトを作成

https://supabase.com にアクセスしてプロジェクトを新規作成してください。

## 2. データベーステーブルを作成

Supabase ダッシュボードの **SQL Editor** で以下を実行してください：

```sql
-- postsテーブル作成
create table posts (
  id          uuid default gen_random_uuid() primary key,
  user_id     uuid references auth.users(id) on delete cascade not null,
  user_email  text,
  content     text not null check (char_length(content) <= 280),
  created_at  timestamptz default now() not null
);

-- インデックス（タイムライン取得を高速化）
create index posts_created_at_idx on posts (created_at desc);

-- Row Level Security を有効化
alter table posts enable row level security;

-- 全員が投稿を閲覧可能
create policy "誰でも投稿を読める"
  on posts for select
  using (true);

-- ログインユーザーが自分の投稿を作成可能
create policy "ログインユーザーが投稿できる"
  on posts for insert
  with check (auth.uid() = user_id);
```

## 3. Realtimeを有効化

Supabase ダッシュボード → **Database** → **Replication** → `posts` テーブルの `INSERT` をオンにしてください。

## 4. config.js を作成

プロジェクト直下に `config.js` を作成し、Supabase の認証情報を記入してください（**このファイルはGitにコミットしないでください**）：

```js
const SUPABASE_URL = 'https://your-project-id.supabase.co';
const SUPABASE_ANON_KEY = 'your-anon-key-here';
```

認証情報は Supabase ダッシュボード → **Project Settings** → **API** で確認できます。

## 5. 動作確認

ブラウザで `index.html` を開き、新規登録 → ログイン → 投稿の流れを確認してください。
