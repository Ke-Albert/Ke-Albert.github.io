---
layout: page
title: 归档
permalink: /archive/
---
已写下文字 {{ site.posts.size }} 篇，长路漫漫！

<input type="search" id="search" aria-label="搜索文章" placeholder="搜索标题、标签或日期…">
<p id="empty" hidden>没有找到匹配的文章。</p>
{% include list.html posts=site.posts %}
