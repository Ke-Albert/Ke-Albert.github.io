---
layout: post
title:  "YOLO系列"
date:   2026-06-06 21:38:00 +0800
tag: 人工智能
published: true
---
之前许多的目标检测方法都是利用一个分类的思想进行检测。具体做法是利用一个滑动窗口将当前图片的部分内容裁切下来输入进一个在多尺度分类上预训练好的分类网络，通过这种方法检测，而YOLO摒弃了分类的方式，而将其视为回归问题。
# YOLO v1~v3

## YOLOv1

YOLOv1，将整个图片分成`sxs`个网格，每个网格预测`c`个类别分数，同时预测`B`个box信息（包括x,y,w,h和一个confidence值，其中x和y是相对于当前的负责预测目标的那个网格的偏移，取值范围在0-1，w和h是相对于原图大小的w和h的量，取值范围也是在0-1，这个confidence值当当前这个网格有目标时，它的值等于预测的box和真实边框的IoU值，如何没有目标时，它的值等于0），所以一共有`sxsx(B*5+c+1)`个参数。

![2026-06-06 2138--YOLO系列-1](/assets/images/2026/yolo-series/01.png)

在预测的时候，会将类别预测得分乘上confidence分数，作为最终的得分。
![2026-06-06 2138--YOLO系列](/assets/images/2026/yolo-series/02.png)

损失函数计算可以分成3个部分
bounding box损失，它只计算正样本的损失，其中宽高的损失计算使用了开根号平方和的方式，这是因为在大目标和小目标时，当出现相同的误差偏移量时，小目标的IoU减少得会更严重，而使用开根号的方式，可以有效缓解这种不平衡现象，惩罚小目标偏移更严重的现象。

confidence损失，它的计算方式有正负样本，其中正样本它的实际的confidence值是1，而负样本它的实际的confidence值应该是0，而预测的结果中，confidence的值就是实时计算得到的iou值

类别损失计算，它只计算正样本的类别损失，即当前的grid cell中有目标落在它范围内。
![2026-06-06 2138--YOLO系列-2](/assets/images/2026/yolo-series/03.png)

![2026-06-06 2138--YOLO系列-3](/assets/images/2026/yolo-series/04.png)

注意，bounding box损失和confidence损失前面加了两个不同的系数，这是为了平衡正负样本的不均衡，而设置的。
![2026-06-06 2138--YOLO系列-4](/assets/images/2026/yolo-series/05.png)

## YOLOv2

预测的参数为x,y,w,h,confidence这5个值，每个box预测这5个值加上类别数，所以有`(5+class)*box_num`个参数，其中x,y是相对于当前的这个grid cell的左上角的偏移量，而w,h是相对于anchord的偏移量。并且针对x,y使用了一个sigmoid激活函数进行限制，理由是在网络训练初期如果不加以限制，那么anchor可能会出现较大偏移，进行限制后能有效地加快训练。

> 图片缺失：Pasted image 20260607162903.png（源 Vault 中未找到附件）
![2026-06-06 2138--YOLO系列-5](/assets/images/2026/yolo-series/06.png)

![2026-06-06 2138--YOLO系列-6](/assets/images/2026/yolo-series/07.png)
yolov2版本做了一系列的增强，包括增加了BN层，使用多尺寸输入，使用Anchor box，使用聚类分析得到先验anchor尺寸等等。


训练时混合了目标检测数据集和分类数据集，如果是遇见了目标检测数据集的数据，那么网络在反向传播时会开启全部的网络参数进行更新，如果是遇见了分类数据集的数据，那么仅仅从架构中和分类相关的部分开始进行反向传播并更新。

引入了passthroughlayer，高宽减半，通道数增加4倍。为的就是更好地融合较底层的分辨率较好的特征图，以增加对小目标的识别能力，并且不是在空间维度进行相加，而是在通道维度进行拼接。

![2026-06-06 2138--YOLO系列-7](/assets/images/2026/yolo-series/08.png)

![2026-06-06 2138--YOLO系列-8](/assets/images/2026/yolo-series/09.png)

## YOLOv3


# YOLOv4

相比于yolov3，改进了backbone，增加了CSP模块，在Neck部分采用了SPP模块（这里在ultralytics版本的yolov3 spp已经使用了）和PAN模块。

![2026-06-06 2138--YOLO系列-9](/assets/images/2026/yolo-series/10.png)

## SPP模块

就是将输入分别分成3条路径，包括3个不同尺寸的池化层，然后进行拼接。

![2026-06-06 2138--YOLO系列-10](/assets/images/2026/yolo-series/11.png)

## PAN模块

PAN结构其实就是在FPN的基础上增加了从底到顶的信息融合。

![2026-06-06 2138--YOLO系列-11](/assets/images/2026/yolo-series/12.png)

但是和原论文PANet中的融合方式不同，在空间维度进行相加，YOLO中是在通道维度进行拼接。

![2026-06-06 2138--YOLO系列-12](/assets/images/2026/yolo-series/13.png)

## CSP模块

CSP模块思想是减少网络的计算量和对显存的占用，同时保证网络的能力不变或者略微提升。进入每个stage（通常是在下采样之后）先将数据划分成两部分，分别计算后再拼接起来。在CSPNet中是按照通道均分，而在YOLO中则是通过两个1x1的卷积层来实现的。然后再在part2后跟一堆blocks，再通过1x1卷积，接着再将两个分支的信息在通道方向进行拼接，最后再通过1x1卷积进一步融合。

![2026-06-06 2138--YOLO系列-16](/assets/images/2026/yolo-series/14.png)

![2026-06-06 2138--YOLO系列-18](/assets/images/2026/yolo-series/15.png)

![2026-06-06 2138--YOLO系列-17](/assets/images/2026/yolo-series/16.png)
## 优化策略

### 计算目标中心坐标
在YOLOv3中，计算预测的目标中心坐标的计算公式是
![2026-06-06 2138--YOLO系列-13](/assets/images/2026/yolo-series/17.png)

但是在YOLOv4中，这样做是不太合理的，比如当真实目标中心非常接近网格的左上角点或者右下角点时，网络的预测值需要趋近于无穷才能取到，而这种很极端的值网络一般无法达到。通过引入一个大于1的缩放系数 `scalexy`，很容易达到0或者1。一般这个值取2。

![2026-06-06 2138--YOLO系列-14](/assets/images/2026/yolo-series/18.png)

偏移范围从0-1现在扩增到了-0.5-1.5。
![2026-06-06 2138--YOLO系列-15](/assets/images/2026/yolo-series/19.png)

### 正样本匹配

在YOLOv4和v5中关于匹配正样本的方法有些不同，主要原因在于上面提到的引入缩放因子，导致偏移量从0-1变成了-0.5，1.5，所以对于同一个GTbox，可以分配给更多的Anchor，即正样本的数量更多了。
![2026-06-06 2138--YOLO系列-19](/assets/images/2026/yolo-series/20.png)

- 将每个GT Boxes与每个Anchor模板进行匹配（这里直接将GT和Anchor模板左上角对齐，然后计算IoU，在YOLOv4中IoU的阈值设置的是0.213）
- 如果GT与某个Anchor模板的IoU大于给定的阈值，则将GT分配给该Anchor模板，如图中的AT 2
- 将GT投影到对应预测特征层上，根据GT的中心点定位到对应cell（注意图中有三个对应的cell，后面会解释）
- 则这三个cell对应的AT2都为正样本

![2026-06-06 2138--YOLO系列-20](/assets/images/2026/yolo-series/21.png)

![2026-06-06 2138--YOLO系列-21](/assets/images/2026/yolo-series/22.png)

### IoU loss

![2026-06-06 2138--YOLO系列-22-IoULoss](/assets/images/2026/yolo-series/23.png)

![2026-06-06 2138--YOLO系列-22](/assets/images/2026/yolo-series/24.png)

![2026-06-06 2138--YOLO系列-GIoU](/assets/images/2026/yolo-series/25.png)

![2026-06-06 2138--YOLO系列-23](/assets/images/2026/yolo-series/26.png)

![2026-06-06 2138--YOLO系列-DIoULoss](/assets/images/2026/yolo-series/27.png)

![2026-06-06 2138--YOLO系列-24](/assets/images/2026/yolo-series/28.png)

![2026-06-06 2138--YOLO系列-CIoULoss](/assets/images/2026/yolo-series/29.png)

# YOLOv5

![2026-06-06 2138--YOLO系列-25](/assets/images/2026/yolo-series/30.png)

YOLOv5和v4相比，在backbone没有大变化，只是在第一层将原来的Focus模块换成了一个6x6大小的卷积层，两者在理论上是等价的，原来的Focus模块和v2中提出的PathroughLayer以及swim-transformer中的parth merge是相同的，并接上一个3x3卷积层，这和直接使用一个6x6大小的卷积层等效。

在Neck部分，首先将SPP换成了SPPF，两者作用等价，但是后者效率更高，串行2个5x5大小的maxpool层和一个9x9大小的等价，川行3个5x5大小的maxpool层和一个13x13大小的等价。

另一部分，就是New CSP-PAN结构，在v4中，neck的PAN结构没有引入CSP，但在v5中，每个c3模块里面都有csp结构。

![2026-06-06 2138--YOLO系列-SPPF](/assets/images/2026/yolo-series/31.png)


YOLOv5中，还对高宽的回归进行了修改，调整后的倍率因子被限制在了0-4之间。
![2026-06-06 2138--YOLO系列-26](/assets/images/2026/yolo-series/32.png)

之前在YOLOv4介绍中有讲过该部分内容，其实YOLOv5也差不多。主要的区别在于GT Box与Anchor Templates模板的匹配方式。在YOLOv4中是直接将每个GT Box与对应的Anchor Templates模板计算IoU，只要IoU大于设定的阈值就算匹配成功。但在YOLOv5中，作者先去计算每个GT Box与对应的Anchor Templates模板的高宽比例，
![2026-06-06 2138--YOLO系列-27](/assets/images/2026/yolo-series/33.png)

然后统计这些比例和它们倒数之间的最大值，这里可以理解成计算`GT Box`和`Anchor Templates`分别在宽度以及高度方向的最大差异（当相等的时候比例为1，差异最小）：

![2026-06-06 2138--YOLO系列-28](/assets/images/2026/yolo-series/34.png)

![2026-06-06 2138--YOLO系列-29](/assets/images/2026/yolo-series/35.png)
![2026-06-06 2138--YOLO系列-30](/assets/images/2026/yolo-series/36.png)

# YOLOx

YOLOx引入了三大特点，anchor-free设计，decoupled head，advanced label assigning strategy(SimOTA)
YOLOx虽然用的是v5的架构，但是是v5.0的版本，而现在v5讲的是v6.1的版本，细微之处有所差异，但主要差异在于Head部分，之前的检测头就是通过一个卷积核大小为1x1的卷积层实现的，**即这个卷积层要同时预测类别分数、边界框回归参数以及object ness，这种方式在文章中称之为coupled detection head（耦合的检测头）**。作者说采用coupled detection head是对网络有害的，如果将coupled detection head换成decoupled detection head（解耦的检测头）能够大幅提升网络的收敛速度。在mask-rcnn中也有解耦的概念，不过有所不同。

![2026-06-06 2138--YOLO系列-31](/assets/images/2026/yolo-series/37.png)

Dcoupled head长这样，预测`Cls.`、`Reg.`以及`IoU`参数分别使用三个不同的分支，这样就将三者进行了解耦。需要注意，YOLOx对于不同特征层的预测头，*其参数不共享*，和FCOS2026-06-21 1658--Anchor-Free网络有区别。
![2026-06-06 2138--YOLO系列-32](/assets/images/2026/yolo-series/38.png)

由于YOLOX是Anchor-Free的网络，所以head在每个位置处直接预测4个目标边界框参数如下如所示，这4个参数分别对应预测目标中心点相对Grid Cell左上角的偏移量，以及目标的宽度、高度因子，注意这些值都是相对预测特征图尺度上的，如果要映射回原图需要乘上当前特征图相对原图的步距stride。

![2026-06-06 2138--YOLO系列-33](/assets/images/2026/yolo-series/39.png)

```python
def decode_outputs(self, outputs, dtype):
    grids = []
    strides = []
    for (hsize, wsize), stride in zip(self.hw, self.strides):
        yv, xv = meshgrid([torch.arange(hsize), torch.arange(wsize)])
        grid = torch.stack((xv, yv), 2).view(1, -1, 2)
        grids.append(grid)
        shape = grid.shape[:2]
        strides.append(torch.full((*shape, 1), stride))

    grids = torch.cat(grids, dim=1).type(dtype)
    strides = torch.cat(strides, dim=1).type(dtype)

    outputs[..., :2] = (outputs[..., :2] + grids) * strides  # 预测目标边界框中心坐标
    outputs[..., 2:4] = torch.exp(outputs[..., 2:4]) * strides  # 预测目标边界框宽度和高度
    return outputs
```


ATSS

Reference

[YOLOV3网络结构分析](https://blog.csdn.net/qq_37541097/article/details/81214953?ops_request_misc=elastic_search_misc&request_id=55ced55e919e2c2768eb69a5d9af6b46&biz_id=0&utm_medium=distribute.pc_search_result.none-task-blog-2~all~ElasticSearch~search_v2-3-81214953-null-null.nonecase&utm_term=yolov&spm=1018.2226.3001.4450)
[YOLOv4网络详解](https://blog.csdn.net/qq_37541097/article/details/123229946)
[YOLOx](https://blog.csdn.net/qq_37541097/article/details/125132817?ops_request_misc=elastic_search_misc&request_id=a66a7fd9c38319ff217a674a9be39546&biz_id=0&utm_medium=distribute.pc_search_result.none-task-blog-2~all~ElasticSearch~search_v2-3-125132817-null-null.nonecase&utm_term=yolo&spm=1018.2226.3001.4450)
[ATSS](https://zhuanlan.zhihu.com/p/353493445)
