---
layout: post
title:  "Grounding DINO"
date:   2026-12-16 21:11:00 +0800
tag: 人工智能
published: true
---
![2026-12-16 2111--Grounding DINO](/assets/images/2026/grounding-dino/01.png)

- 论文名称：Grounding DINO: Marring DINO with Grounded Pre-Training for Open-Set Object Detection

	DINO指的是这篇[DINO: DETR with Improved DeNoising Anchor Boxes for End-to-End Object Detection](https://arxiv.org/abs/2203.03605)

- 发布时间：2023-03-09
- 会议/期刊：ECCV 2024
- 任务类型：开放集目标检测、指代表达理解
- 方法类型：Transformer、视觉语言多模态
- 一句话描述：将DINO检测器与视觉语言定位预训练结合，通过跨模态融合，根据类别名称或自然语言描述检测图中的目标

借鉴了2026-12-17 1636--GLIP中的双向跨模态融合，将之前的DINO工作和GLIP结合起来

![2026-12-16 2111--Grounding DINO-3](/assets/images/2026/grounding-dino/02.png)

训练所采用的文本特征包括2个，目标检测和Grounding，目标检测的就从类别列表中随机抽取并拼接在一起，短语定位的直接使用，图像描述的使用GLIP生成伪标注框变成短语定位。
# 紧密的模态融合

![2026-12-16 2111--Grounding DINO-1](/assets/images/2026/grounding-dino/03.png)

通用的目标检测框架，分成3部分，Backbone、Neck（Encoder)、Head（Decoder）。

特征融合在Neck\query initialization\Head这三个部分都可以进行融合。之前基于CNN的架构，语言特征和图像特征不好融合，而基于Transormer的架构则能进行融合。

neck
- 一个Feature Enhancer，通过堆叠自注意力、text-to-image cross-attention、image-to-text cross-attention、作为neck

语言引导的查询选择方法作用在query初始化

跨模态的解码器
- 图像和文本的交叉注意力层提升query的特征表达

# 基于大量样本预训练的零样本迁移

- sub-sentence level text features

		优化了grounded training方法，GLIP的方法通过按照随机顺序把所有类别拼接成一个句子，但是计算注意力的时候，不同类别之间它们会相互干扰。通过增加注意力掩膜，移除不同类别之间的注意力。
# 架构

![2026-12-16 2111--Grounding DINO-2](/assets/images/2026/grounding-dino/04.png)

Grounding DINO是一个dual-encoder-single-decoder架构。它包括了
- image backbone(here is swin-transformer), text backbone(BERT)
- Feature Enchancer(image and text feature fusion)
- language-guided query selection module for query initialization
- Cross-modality decoder

最后一层输出的query被用作预测目标框和类别

## Feature Extraction and Enhancer

文本通过BERT提取，图片通过Swin Transformer提取，将这两个送入Feature Enhancer模块中融合，文本这边使用的是自注意力，图片这边用的是Deformable Self-Attention，然后分别作为Q/KV输入进图片到语言和语言到图片的交叉注意力计算，叠加6层。

## Language-Guided Query Selection

![Pasted image 20261219185352](/assets/images/2026/grounding-dino/05.png)

设定要选择900个query，通过两个特征矩阵相乘，得到图像-文本的相乘结果，然后沿着最后一维度计算最大值，取前TOP900个query的索引。通过取到的这900个索引提取特征初始化queries，query使用混合形式，包括位置部分和类别部分，位置初始化成ecoder的输出，类别部分设置成可学习。

## 跨模态解码器

跨模态的query先计算自注意力，然后作为Q去和图像特征计算交叉注意力，再作为Q去和文本特征计算交叉注意力，最后经过一个FFN输出。

## 损失计算

损失包括3部分，预测的类别和文本标注的对比损失，目标框的L1和GIOU损失，通过2026-11-20 1400--匈牙利匹配算法匹配，也是这3个损失，权重配比是2/5/2，最终计算损失的时候的权重配比是1/5/2

# 源码解析

1. self.gamma_v和gamma_l数值稳定？

		在源码中计算双向注意力有两个可学习的变量`self.gamma_v和self.gamma_l`，控制融合后的注意力和原来的值进行残差连接时的分量，图像和文本两个分支自身已具有一定的表达能力，只是在训练初期新加入的跨模态注意力层在随机初始化的时候，还没有学会正确融合图像和文本，因此在训练初期让跨模态注意力只对原特征进行微小的修改，随着训练的进行，网络可以学会每个通道应该融合多少的信息。

混合参考了MMDetection和IDEA官方源码实现

![2026-12-16 2111--Grounding DINO-5](/assets/images/2026/grounding-dino/06.png)

![2026-12-16 2111--Grounding DINO-6](/assets/images/2026/grounding-dino/07.png)
encoder的注意力的计算顺序和论文不同，源码中先进行跨模态融合，再计算各自的自注意力。目的可以推测是，让文本-图像信息提前交互，而不是等到下一层的自注意力计算时再进行交互。

图像特征的提取，前3个stage的多尺度特征，特征图大小不同，通道数不同，通过一个1x1卷积统一将通道数调正至256大小，最后一个stage再额外通过一个3x3卷积，步长为2得到第4个尺度。将这4个多尺度特征，在高宽维度展平形成空间位置数量，后面的query selection就是从这展平的空间位置中去取900个作为初始的query。

图像展平后，还原位置时需要知道展平后的token位于原图的哪个位置，因此还需要记录每个尺度的空间尺寸以及每个尺度在展平序列中的起始位置，后面进行可变性注意力和生成参考框的时候，会用到这些信息。


文本的特征提取，通过BERT先经过分词处理，得到每个分词的编号同时得到注意力掩膜，配置好位置编码。


多模态交互的基础：图像和文本的特征维度一致比如`[Bs,token_image,dim],[Bs,token_text,dim]`

## Feature Enhancer

![2026-12-16 2111--Grounding DINO-7](/assets/images/2026/grounding-dino/08.png)

![2026-12-16 2111--Grounding DINO-8](/assets/images/2026/grounding-dino/09.png)

图像这边为了减少计算量，计算自注意力时，采用多尺度的可变形注意力机制2026-11-24 1643--Deformable DETR
文本这边计算注意力则是使用常规的注意力计算架构。

![2026-12-16 2111--Grounding DINO-9](/assets/images/2026/grounding-dino/10.png)

双向跨模态注意力本质：同一张关系矩阵沿两个不同的方向归一化，分别更新视觉和文本的特征
## pre decoder

query selection，计算区域和文本的匹配程度，核心操作就是计算两个增强后的模态特征的矩阵相乘结果，接着为了对齐256的文本特征维度，需要将不存在的token填充为负无穷（因为每个样本的文本token长度不一样，可是设定的文本特征维度是256大小，用来计算文本匹配分数的槽位数量，所以需要将其对齐，不够的进行填充）

对齐后，我们先在最后一维取max，再取top900得到位置索引。有了索引后，根据多尺度的起始位置和每个尺度的大小，反解出索引的在原特征图上的二维坐标（网格的中心位置），然后加上初始化的宽高（每个尺度初始化的宽高不同）得到初始框，再经过encoder的边界框预测头进一步修正这个初始框，将其作为第一个decoder query的初始框


query的组成：包括类别和语言引导选出的候选框`[Bs,900,256],[Bs,900,4]`

## Decoder

![2026-12-16 2111--Grounding DINO-10](/assets/images/2026/grounding-dino/11.png)

![2026-12-16 2111--Grounding DINO-11](/assets/images/2026/grounding-dino/12.png)

先计算自注意力，让900个query之间进行信息交互

`Q=K=content query + pos embedding; V=content query`
```python
q=k=tgt+query_pos

tgt2=self.self_attn(q,k,tgt)[0]
```

计算和文本、图像的交叉注意力，图像的交叉注意力计算仍然使用可变形注意力。

检测框修正

![2026-12-16 2111--Grounding DINO-12](/assets/images/2026/grounding-dino/13.png)
每层decoder都会预测一个边界框偏移量，和2026-11-24 1643--Deformable DETR中一样，采用增加型的边界框修正，当前预测的边界框偏移量（未经过sigmoid）加上上一层的经过反sigmoid函数计算的偏移量，再通过sigmoid函数激活得到本层的偏移量。

```python
delta = self.bbox_embed[layer_id](output)

new_reference_points = (
    inverse_sigmoid(reference_points) + delta
).sigmoid()
```

数学表达式如下：
$boxed{ b_{l+1} = \sigma\left( \sigma^{-1}(b_l)+\Delta b_l \right) }$

实际上，第6层有两个分支输出，一个是延续着前5层的逻辑修正偏移量，一个分支是按照预测的逻辑，额外增加一个归一化。重点是区分Reference Box 用于指导模型下一步去哪里提取图像特征，Prediction Box 则用于输出检测结果和计算监督损失。它们共享大量计算，但源码中保留了两条计算路径。

![2026-12-16 2111--Grounding DINO-4](/assets/images/2026/grounding-dino/14.png)

计算这个框是哪个类别

decoder输出的类别特征`[Bs,900,256]`,对应的文本特征`[Bs,token_text,256]`，常规的做法可能是直接接上一个线性投影将其投影到类别数量上去`nn.Linear(256,80)`，而这里再次采用对比嵌入，即直接将两个矩阵相乘计算匹配分数，然后把`token_text`的维度补齐到256，接着计算sigmoid，这里没有使用softmax是因为同一个目标可能对应着多个token，它们共同来描述这个目标，因此这些匹配分数可以不用相加等于1。

# Reference

[Grounding DINO视频讲解](https://www.bilibili.com/video/BV1Bk1vz8E3a/?spm_id_from=333.337.search-card.all.click&vd_source=276daa9207bfc3366d4730ad90187a50)
