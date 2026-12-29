---
layout: post
title:  "faster_rcnn"
date:   2026-04-18 17:31:00 +0800
tag: 人工智能
published: true
---
记学习faster_rcnn源码

# train_res50和my_dataset

res50提供了backbone和FPN的预训练权重，mobilenetv2只提供了backbone的权重，因为mobilenet没有实现FPN的结构。

mydataset中，可以参考parse_xml_to_dict的递归解析写法，以及使用了draw_box方法显示图像和标注信息。

draw_box方法需要接收对应的参数，它们的维度形状是这样的。
![Pasted image 20260418175402](/assets/images/2026/faster-rcnn/01.png)

# faster-rcnn-framework

框架整体由三个部分构成，backbone-RPN-roi_heads，图中虚线的部分只在训练时会用到。

![Pasted image 20260418192656](/assets/images/2026/faster-rcnn/02.png)

**注意在输入进网络前，还会对图像进行归一化和缩放处理，这一步没有放到数据集加载中进行。** 
在框架中定义了三个主要的步骤，backbone,rpn,roihead，加上一个后处理postprocess，后面也就是进入到这些步骤里面进行拆解。

```python
#in train
data_transform = {  
    "train": transforms.Compose([transforms.ToTensor(),  
                                 transforms.RandomHorizontalFlip(0.5)]),  
    "val": transforms.Compose([transforms.ToTensor()])  
}

# in faster_rpn_framework，整体的训练流程如下
def forward(self,...):
	...
	images, targets = self.transform(images, targets)  # 对图像进行预处理，预处理包括  
# 归一化，和resize，resize并不是将图像缩放到统一大小，而是规定图像的最小最大边长
	#输入进backbone
	features = self.backbone(images.tensors)  # 将图像输入backbone得到特征图
	...
	#输入进RPN
	proposals, proposal_losses = self.rpn(images, features, targets)
	...
	# 将rpn生成的数据以及标注target信息传入fast rcnn后半部分  
	detections, detector_losses = self.roi_heads(features, proposals,images.image_sizes, targets)  
  
# 对网络的预测结果进行后处理（主要将bboxes还原到原图像尺度上）  
	detections = self.transform.postprocess(detections, images.image_sizes, original_image_sizes)
```

# 输入前的变换transform

会进行2个变换操作，一个是对图像进行归一化操作，然后对图像和目标缩放，使其在指定的最小边长和最大边长范围内，这个操作是定义在fasterrcnn框架内的，和dataloader内部的dataset里的transform不一样。

在dataloader加载时，由于在定义dataset时，只做了两个步骤，一个是翻转，一个是转成tensor格式，所以加载的数据存在着高宽不统一的情况，不同的图片其大小不一定是相同的，如果采用dataloader中默认的自动打包方法，[它会将这些tensor沿着batch维度，通常是第一个维度，进行打包](https://docs.pytorch.org/docs/stable/data.html#dataloader-collate-fn:~:text=This%20is%20the%20most%20common%20case%2C%20and%20corresponds%20to%20fetching%20a%20minibatch%20of%20data%20and%20collating%20them%20into%20batched%20samples%2C%20i.e.%2C%20containing%20Tensors%20with%20one%20dimension%20being%20the%20batch%20dimension%20(usually%20the%20first))，但是在这里会出错，因为图像高宽不一致。[所以需要实现一个自定义的collate_fn，可以在它内部实现比如将图像统一到一个batch中最大的长度上](https://docs.pytorch.org/docs/stable/data.html#dataloader-collate-fn:~:text=A%20custom%20collate_fn%20can%20be%20used%20to%20customize%20collation%2C%20e.g.%2C%20padding%20sequential%20data%20to%20max%20length%20of%20a%20batch.)。不过这里的实现是放在了输入进backbone之前的transform中。

```python
def collate_fn(batch):  
    # 返回的是tuple(tuple1(images),tuple2(label))  
    return tuple(zip(*batch))
```

```python
class GeneralizedRCNNTransform(nn.Module):
	def normalize(self,image):
		# [:, None, None]: shape [3] -> [3, 1, 1]  这里将原来的一维变为3维
		return (image - mean[:, None, None]) / std[:, None, None]
	
	def resize(self,image,target):
		image=_resize_image(...)
		
		bbox=resize_boxes(...)
		...
	
	def batch_images(self,images,size_divisible=32):
		...
		# 将height向上调整到stride的整数倍  
		max_size[1] = int(math.ceil(float(max_size[1]) / stride) * stride)  
		# 将width向上调整到stride的整数倍  
		max_size[2] = int(math.ceil(float(max_size[2]) / stride) * stride)
		batched_imgs=images[0].new_full(batch_shape,0)
		for img,pad_img in zip(images,batched_imgs):
			pad_img[: img.shape[0], : img.shape[1],
			:img.shape[2]].copy_(img)
		
	def postprocess(self,result,image_shapes,original_image_shapes):
		...
		boxes = resize_boxes(boxes, im_s, o_im_s)  # 将bboxes缩放回原图像尺度上
		...
```

在transform中，核心步骤就3个，归一化、缩放、打包。缩放这一步骤是单独地对该batch中每个图像进行缩放，将其图像大小限制在规定的范围内部，使用的是双线性插值采样，缩放后还需要对这个batch的图像进行打包，此时就需要计算出当前batch中的最大的高和宽，将其扩充到32的整数倍后，再使用0值进行填充，这样当前batch的图像大小就统一了。

**在结果后处理时，注意这里的resize_boxes的形参参original_size和new_size的实际参数是反转了的，即结果的box信息放在了original_size上，就是一个反转正负抵消的操作，变换回到原图上**

# RPN（Region-Proposal-Network)

## RPN-Head

首先经过backbone输出的特征层，输入进RPN的第一个结构就是RPN-Head，这一部分负责预测特征图上的目标概率和四个坐标值。

```python 
# 3x3 滑动窗口  ，这里首先使用一个3x3的卷积核处理
	self.conv = nn.Conv2d(in_channels, in_channels, kernel_size=3, stride=1, padding=1)  
# 计算预测的目标分数（这里的目标只是指前景或者背景）  这里很明显，由于只输出了num_anchors的通道数，所以在计算损失时使用的是二值交叉熵损失。每个cell中预测num_anchors个anchor，每个anchor中的前景或者背景的值得分
	self.cls_logits = nn.Conv2d(in_channels, num_anchors, kernel_size=1, stride=1)  
# 计算预测的目标bbox regression参数  ，这里就是4倍的num_anchors，每个cell下的每个anchor有4个坐标值,x,y,w,h。
	self.bbox_pred = nn.Conv2d(in_channels, num_anchors * 4, kernel_size=1, stride=1)
```

**总结，RPN-Head负责预测出每个特征图上的预测目标概率和bboxes regression参数**
## RPN-AnchorGenerator

AnchorGenerator负责为每个特征图根据设定的anchor大小和anchor的高宽比生成anchor。

```python

def set_cell_anchors(self,dtype,device):
	# 根据提供的sizes和aspect_ratios生成anchors模板  
	# anchors模板都是以(0, 0)为中心的anchor，这里生成的anchor对应的是原图上的尺度，这里的原图是指输入进backbone前，打包成batch时使用0值padding后的统一大小。
	cell_anchors = [  
	    self.generate_anchors(sizes, aspect_ratios, dtype, device)  
	    for sizes, aspect_ratios in zip(self.sizes, self.aspect_ratios)#为每一个特征层生成一个anchors模板  
	    #如果只有一个特征层，则sizes格式为((8,64,128,...),)，若为多个特征层，则可能为((8,),(64),...)这样的嵌套  
	] 

def generate_anchors(self, scales, aspect_ratios, dtype=torch.float32, device=torch.device("cpu")):
	...
	ws = (w_ratios[:, None] * scales[None, :]).view(-1)#[:,None],[None,:]广播机制，转换为[m,1]和[[1,n]，这样可以获取mn的组合  
	hs = (h_ratios[:, None] * scales[None, :]).view(-1)
	# 生成的anchors模板都是以（0, 0）为中心的, shape [len(ratios)*len(scales), 4]  
	base_anchors = torch.stack([-ws, -hs, ws, hs], dim=1) / 2
	...
	
```

计算完位于原点的anchor模板后，要根据每个特征图上映射到原图上的位于原点的anchor模板生成在原图上的一系列anchor。

```python
grid_anchors(self,grid_size,strides):
	#计算预测特征图对应原始图像上的所有anchors的坐标
	...
	# 遍历每个预测特征层的grid_size，strides和cell_anchors  
	for size, stride, base_anchors in zip(grid_sizes, strides, cell_anchors):
	# 将anchors模板与原图上的坐标偏移量相加得到原图上所有anchors的坐标信息(shape不同时会使用广播机制)  
	shifts_anchor = shifts.view(-1, 1, 4) + base_anchors.view(1, -1, 4)#这里的意思是shifts代表（M,1,4)M个网格，base_anchors(1,N,4)  
	#一个像素点有N个不同高宽比例的anchor，M个网格中每一个网格通过偏移量生成N个最终的anchor，得到的形状为(M,N,4)  
	anchors.append(shifts_anchor.reshape(-1, 4))
```

得到的`anchor_over_all_feature_maps`是一个list列表，记录了所有特征图在原图(打包后的图像大小)上的所有anchor位置信息，然后将这个列表复制batch_size次，并在feature_nums维度进行展平，得到最终的`anchors`形状是`[B,all_anchors,4]`
![Pasted image 20260419165145](/assets/images/2026/faster-rcnn/03.png)

## RPN-Proposals

在RegionProposalNetwork中就是对上面的进行汇总，包括计算前景背景的概率、预测的四个坐标值的偏移量、生成锚点框，并进行后续的处理包括筛选锚框、计算损失等。

**注意，当在计算proposals时，Faster rcnn是拿来用RPN提供的proposals，而不会沿着proposals这条线路进行反向传播，所以在将RPN head预测得到的边界框回归参数作用于构建的anchors上时，需要detach掉。而后续在RPN中计算损失时用的仍然是边界框回归参数**


```python
forward(self,images,features,targets=None):
	#这里features是backbone输出的各个特征层组成的有序字典
	features=List(features.values())
	
	[Tensor:[batch,anchors,h,w],...],[Tensor:[batch,anchors*4,h,w],...]
	objectness, pred_bbox_deltas = self.head(features)
	
	anchors = self.anchor_generator(images, features)
	
	#这里的作用是计算出每个特征层上的锚框数量，因为现在的anchors是把所有特征层的锚框集中在一起的结果，形状是[batch_size,total_anchors_num,4]，通过计算每个特征层的具体的锚框数量后续可以分离属于每个特征层自己的锚框。
	#[anchors_num_per_cell,height,width]
	num_anchors_per_level_shape_tensors = [o[0].shape for o in objectness]  
	num_anchors_per_level = [s[0] * s[1] * s[2] for s in num_anchors_per_level_shape_tensors]
	
	# 调整内部tensor格式以及shape，这么做的目的是方便后续将预测值和anchor结合进行计算
#[featurs_num*batch_size*anchors,1],[featurs_num*batch_size*anchors,positions],将全部特征层、全部batch上的anchors合在一起
	objectness, pred_bbox_deltas = concat_box_prediction_layers(objectness,  pred_bbox_deltas)
	
	#计算提出的所有锚点框
	proposals=self.box_coder.decode(pred_bbox_deltas.detach(),anchors)
	
	# 筛除小boxes框，nms处理，根据预测概率获取前post_nms_top_n个目标  
	boxes, scores = self.filter_proposals(proposals, objectness, images.image_sizes, num_anchors_per_level)
	
	losses = {}  
	if self.training:  
	    assert targets is not None  
	    # 计算每个anchors最匹配的gt，并将anchors进行分类，前景，背景以及废弃的anchors  
	    labels, matched_gt_boxes = self.assign_targets_to_anchors(anchors, targets)  
	    # 结合anchors以及对应的gt，计算regression参数  
	    regression_targets = self.box_coder.encode(matched_gt_boxes, anchors)  
	    loss_objectness, loss_rpn_box_reg = self.compute_loss(  
	        objectness, pred_bbox_deltas, labels, regression_targets  
	    )  
	    losses = {  
	        "loss_objectness": loss_objectness,  
	        "loss_rpn_box_reg": loss_rpn_box_reg  
	    }  
	return boxes, losses
```

![2026-04-18 1731--backbone features](/assets/images/2026/faster-rcnn/04.png)

```python
def filter_proposals(self,proposals,objectness,
	image_shapes,num_anchors_per_level):
	...
	objectness = objectness.detach()#对于fast r-cnn proposals是输入参数，不是中间变量，可以理解为  
#叶子节点，且require_grad=False，detach和直接指定requires_grad=False不同之处在于前者会创建一个新的变量  
#与原来的共享内存，但是从计算图上分离，不再计算梯度，而后者是直接在原变量上不计算梯度  
	objectness = objectness.reshape(num_images, -1)
	
	# levels负责记录分隔不同预测特征层上的anchors索引信息，这里的是用idx的值填充
	levels = [torch.full((n, ), idx, dtype=torch.int64, device=device)  
          for idx, n in enumerate(num_anchors_per_level)]
          #[tensor(0,0,...,0),tensor(1,...,1),...]  
	levels = torch.cat(levels, 0)#一个维度，如果是5个特征层则会是tensor(0,0,..,4,...,4)，anchors已经拼接到了一起，需要  
	#靠levels来区分anchor属于哪一层
	
	...
	# 获取每张预测特征图上预测概率排前pre_nms_top_n的anchors索引值,注意这里是使用的pre_nms_top_n的值，是在nms之前
	#shape [B,num_features*topk]
	top_n_idx = self._get_top_n_idx(objectness, num_anchors_per_level)
	
	...
	for boxes, scores, lvl, img_shape in zip(proposals, objectness_prob, levels, image_shapes):  
		# 调整预测的boxes信息，将越界的坐标调整到图片边界上  
		boxes = box_ops.clip_boxes_to_image(boxes, img_shape)  
	  
	    # 返回boxes满足宽，高都大于min_size的索引  
	    keep = box_ops.remove_small_boxes(boxes, self.min_size)  
	    boxes, scores, lvl = boxes[keep], scores[keep], lvl[keep]  
	  
	    # 移除小概率boxes，参考下面这个链接  
	    # https://github.com/pytorch/vision/pull/3205  
	    keep = torch.where(torch.ge(scores, self.score_thresh))[0]  
	    # ge: >=  
	    boxes, scores, lvl = boxes[keep], scores[keep], lvl[keep]  
	  
	    # non-maximum suppression, independently done per level  
	    keep = box_ops.batched_nms(boxes, scores, lvl, self.nms_thresh)2026-05-28 1550--NMS-非极大值抑制
	  
	    # keep only topk scoring predictions  
	    keep = keep[: self.post_nms_top_n()]  
	    boxes, scores = boxes[keep], scores[keep]  
	  
	    final_boxes.append(boxes)  
	    final_scores.append(scores)  
	return final_boxes, final_scores
```

![2026-04-18 1731--proposals-levels](/assets/images/2026/faster-rcnn/05.png)

**注意：这里是对每个特征层都去计算该特征层的前pre_nms_top_n的索引信息，所以需要首先将预测结果按照不同的特征层进行切割。同时，在计算具体的pre_nms_top_n的值 的时候，需要注意在训练和预测的时候，设置的pre_nms_top_n的取值是不同的。** 

由于我们是遍历每个特征层，在每个特征层上计算`topk`的索引值，因此这个索引值是从0开始的，如果有多个特征层，需要在从第二个特征层开始加上`offset`偏移量，这个偏移量的值就是前一个特征层上的`anchors`的数量，最后我们将得到的全部索引值在维度1上进行拼接。

```python
def _get_top_n_idx(self,objectness,num_anchors_per_level):

	# 遍历每个预测特征层上的预测目标概率信息，这里的split就是让objectness在dim=1的维度上，按照num_anchors_per_level提供的每个特征层的anchors的个数进行分割
	for ob in objectness.split(num_anchors_per_level, 1):
	#在1这个维度，以每个特征层的长度进行分割  
	    if torchvision._is_tracing():  
	        num_anchors, pre_nms_top_n = _onnx_get_num_anchors_and_pre_nms_top_n(ob, self.pre_nms_top_n())  
	    else:  
	        num_anchors = ob.shape[1]  # 预测特征层上的预测的anchors个数 
	        pre_nms_top_n = min(self.pre_nms_top_n(), num_anchors)  
	  
	    # Returns the k largest elements of the given input tensor along a given dimension  
	    _, top_n_idx = ob.topk(pre_nms_top_n, dim=1)  
	    #top_n_idx是从0开始，而我们是遍历每一个特征层并使用topk进行筛选，所以需要加上偏移量  
	    r.append(top_n_idx + offset)  
	    offset += num_anchors  
	return torch.cat(r, dim=1)
```

在遍历每张图像的相关信息的时候，需要将预测值纠正回图像自身大小限制上去。就是将越界的预测的锚框那部分调整至图像边缘处。

```python
def clip_boxes_to_images(boxes,size):
	...
	boxes_x = boxes_x.clamp(min=0, max=width)   # 限制x坐标范围在[0,width]之间  
	boxes_y = boxes_y.clamp(min=0, max=height)  # 限制y坐标范围在[0,height]之间
	...
```

**总结：根据概率得分，在每个预测特征层上筛选出2000个框（training阶段），相当于filter_proposals这一步一直在管理anchors的索引信息，在初步筛选出来的框里面，调整超过图片边界的框，提出框宽或高小于1的框，利用这个索引获取这些框的坐标和objectness信息，得到了boxes和scores。**

损失计算，分为了三步
### 为每个anchor分配最匹配的那个gt框

输入进`assign_targets_to_anchors`方法的参数中，`anchors`和`targets`都是一个列表，里面有batch大小个元素在这里是8。这里，anchors是前面生成的anchors，所有特征层上的anchor数量都放置在了0维上。
![2026-04-18 1731--assigin_targets_to_anchors](/assets/images/2026/faster-rcnn/06.png)

首先，遍历每张图片的anchors和真实的targets，如果该图中没有targets，则记录0，否则首先需要计算每个gt_box和每个anchor的IoU值。

在计算IoU值时，分别计算两个boxes的面积，然后以targets为基准，计算每一个targets的左上角和右下角坐标对于所有anchors的左上角和右下角坐标的最大和最小值。这里面用到了广播机制。

有了每个target和所有anchor的IoU值后，就可以**计算每个anchor和gt匹配的IoU最大的那个索引了**，注意这里把anchor放在了最前方，而不是gt，**不是计算每个gt和anchor匹配的IoU最大的那个索引**，可以按照维度的方式来理解，如果是前者，那么假设anchor的数量是10k个，gt的数量是10个，那个构建的tensor是[10k,10]，意味着最终我们得到的结果是[10k,1]，对于每个anchor，从10个gt中找出和这个anchor匹配的IoU最大的那个gt，如果是后者，那么构建的tensor是[10,10k]，意味着最终我们得到的结果是[10,1]，对于每个gt，从10k个anchor中找出和这个gt匹配的IoU最大的那个anchor，显然这是不符合我们的需要的，有了最大值和对应的索引后，就可以根据阈值将不符合的那些anchor标记成负样本和丢弃的样本。但是为了丰富我们的正样本，还需要一条额外的准则。

正样本标记有两个准则，1个是每个gt与所有anchor的IoU值中最大的那个对应的anchor标记为正样本，另一个是取每个anchor中，与所有的gt的IoU值最大的值且大于阈值的。

这里存在一个GT3没有匹配到anchor，即anchor5与所有的gt的最大值是gt3，但是该gt最大值小于阈值0.7，所以这个anchor5被标记成丢弃的anchor，从matches上看，anchor0，1，3匹配到了gt2，1，0，唯独gt3没有被匹配到，现在就需要去找能够和gt3匹配到的最大的IoU值的那个anchor是哪一个。

![2026-04-18 1731--gt_anchors_iou](/assets/images/2026/faster-rcnn/07.png)

通过在维度1上找到所有的gt对应的anchor的IoU最大值，形状是`[gt_num,]`，并找到每个gt boxes与其iou最大的anchor索引，一个gt匹配到的最大iou可能有多个anchor，构建了(gt,anchor)索引对，然后获取第一维的anchor索引，使用all_matches中最初的没有通过阈值修改的值，通过anchor索引获取这些值，然后覆盖在matches上，得到最终的索引结果。
![2026-04-18 1731--gt_pred_pairs](/assets/images/2026/faster-rcnn/08.png)
![2026-04-18 1731--pre_inds_to_update](/assets/images/2026/faster-rcnn/09.png)

最终，`assign_targets_to_anchors`返回的是两个值，一个是有效的anchors正样本标签掩膜，它的取值有-1（代表丢弃样本），0（代表负样本），和1（代表正样本），一个是由每个anchors对应的gt box信息，其中负样本和丢弃的anchor它们的gt box信息被集中映射到了gt 0上，但是没有关系，我们是通过labels有效正样本标签先去获取有效的anchor，再去获取这些有效的anchor对应的gt box的。


```python
def set_low_quality_matches_(self,matches,all_matches,match_quality_matrix):
	#对于每个gt,找到和其IoU值最大的值
	highest_quality_foreach_gt, _ = match_quality_matrix.max(dim=1)  # the dimension to reduce.
	# 寻找每个gt boxes与其iou最大的anchor索引，一个gt匹配到的最大iou可能有多个anchor
	gt_pred_pairs_of_highest_quality = torch.where(  
    torch.eq(match_quality_matrix, highest_quality_foreach_gt[:, None])  
)
	# Example gt_pred_pairs_of_highest_quality:  
	#   tensor([[    0, 39796],  
	#           [    1, 32055],  
	#           [    1, 32070],  
	#           [    2, 39190],  
	#           [    2, 40255],  
	#           [    3, 40390],  
	#           [    3, 41455],  
	#           [    4, 45470],  
	#           [    5, 45325],  
	#           [    5, 46390]])  
	# Each row is a (gt index, prediction index)  
	# Note how gt items 1, 2, 3, and 5 each have two ties
	pre_inds_to_update = gt_pred_pairs_of_highest_quality[1]  
	# 保留该anchor匹配gt最大iou的索引，即使iou低于设定的阈值  
	matches[pre_inds_to_update] = all_matches[pre_inds_to_update]
	

def proposal_matcher(match_quality_matrix):
	# M x N 的每一列代表一个anchors与所有gt的匹配iou值  
	# matched_vals代表每列的最大值，即每个anchors与所有gt匹配的最大iou值  
	# matches对应最大值所在的索引  
	matched_vals, matches = match_quality_matrix.max(dim=0)  # the
	#dimension to reduce.	
	
	if self.allow_low_quality_matches:
		# 这里使用拷贝，为的就是不让对matches或者对
		# all_matches的改变影响到任何一方
		all_matches=matches.clone()
	else:
		all_matches=None
	
	#将IoU值在low和high之间的那些对应着的索引值修改成-2，小于low的索引值修改成-1
	...
	
	#对正样本的补充，对应于正样本定义的第二条规则，对于一些anchor没有匹配到的GTbox，则将GTbox与anchors最大的IoU也纳入正样本  
	if self.allow_low_quality_matches:  
	    assert all_matches is not None  
	    self.set_low_quality_matches_(matches, all_matches,
	    match_quality_matrix)
	
	return matches
	
	
def box_iou(boxes1,boxes2):
	area1 = box_area(boxes1)  
	area2 = box_area(boxes2)  
  
	#  When the shapes do not match,  
	#  the shape of the returned output tensor follows the broadcasting rules  
	lt = torch.max(boxes1[:, None, :2], boxes2[:, :2])  # left-top [N,M,2]  
	rb = torch.min(boxes1[:, None, 2:], boxes2[:, 2:])  # right-bottom [N,M,2]  
	  
	wh = (rb - lt).clamp(min=0)  # [N,M,2]  
	inter = wh[:, :, 0] * wh[:, :, 1]  # [N,M]  
	  
	iou = inter / (area1[:, None] + area2 - inter)  
	return iou

def assign_targets_to_anchors(self,anchors,targets):
	labels=[]#用来记录anchor是正样本、背景还是丢弃的类别（1，0，-1）
	matched_gt_boxes=[]#用来记录和anchor匹配的那个gt，这里一个gt可以匹配上多个anchor
	# 遍历每张图像的anchors和targets  
	for anchors_per_image, targets_per_image in zip(anchors, targets):  
	    #targets_per_image里面有一系列来自于xml的信息，包括边界框  
	    gt_boxes = targets_per_image["boxes"]  
	    if gt_boxes.numel() == 0:#获取其元素个数  
	        device = anchors_per_image.device  
	        matched_gt_boxes_per_image =
	        torch.zeros(anchors_per_image.shape, dtype=torch.float32,
	        device=device)  
	        labels_per_image = torch.zeros((anchors_per_image.shape[0],),
	        dtype=torch.float32, device=device)  
	    else:  
	        # 计算anchors与真实bbox的iou信息  
	        # set to self.box_similarity when
	        #https://github.com/pytorch/pytorch/issues/27495 lands  
	        #[GT_num,anchors]        
	        match_quality_matrix = box_ops.box_iou(gt_boxes,
	        anchors_per_image)  
	        # 计算每个anchors与gt匹配iou最大的索引（如果iou<0.3索引置为-1，0.3<iou<0.7索引为-2），得到的matched_idxs的取值有-2，-1，和>=0的正常gt的索引值 
	        matched_idxs = self.proposal_matcher(match_quality_matrix)  
	        # 这里使用clamp设置下限0是为了方便取每个anchors对应的gt_boxes信息  
	        # 负样本和舍弃的样本都是负值，所以为了防止越界直接置为0  
	        # 因为后面是通过labels_per_image变量来记录正样本位置的，  
	        # 所以负样本和舍弃的样本对应的gt_boxes信息并没有什么意义，  
	        # 反正计算目标边界框回归损失时只会用到正样本。这里容易造成误会的是将负样本和舍弃的样本设置成0值，会不会污染原本存在的0值，即当前的anchor恰好对应的就是第0个gt，如果只有matched_idxs的信息，确实会造成误解，但是，我们后续使用的是labels_per_image这个掩膜来记录正样本位置的，相当于其中的0需要同时满足在matched_gt_boxes_per_image中是gt0，以及在labels_per_image中是有效值。
	        matched_gt_boxes_per_image =gt_boxes[matched_idxs.clamp(min=0)] 
	  
	        # 记录所有anchors匹配后的标签(正样本处标记为1，负样本处标记为0，丢弃样本处标记为-2)  
	        labels_per_image = matched_idxs >= 0  
	        labels_per_image = labels_per_image.to(dtype=torch.float32)  
	  
	        # background (negative examples)  
	        bg_indices = matched_idxs ==
	        self.proposal_matcher.BELOW_LOW_THRESHOLD  # -1  
	        labels_per_image[bg_indices] = 0.0  
	  
	        # discard indices that are between thresholds  
	        inds_to_discard = matched_idxs ==
	        self.proposal_matcher.BETWEEN_THRESHOLDS  # -2  
	        labels_per_image[inds_to_discard] = -1.0  
	  
	    labels.append(labels_per_image)  
	    matched_gt_boxes.append(matched_gt_boxes_per_image)  
	return labels, matched_gt_boxes
```

### 计算回归参数

将每个anchors对应的gt box坐标和anchors的坐标输入进`encode`方法中。

![2026-04-18 1731--gt box regression](/assets/images/2026/faster-rcnn/10.png)

```python
def encode_boxes(reference_boxes,proposals,weights):
	# perform some unpacking to make it JIT-fusion friendly  
	wx = weights[0]  
	wy = weights[1]  
	ww = weights[2]  
	wh = weights[3]  
	  
	# unsqueeze()  
	# Returns a new tensor with a dimension of size one inserted at the specified position.  
	proposals_x1 = proposals[:, 0].unsqueeze(1)  
	proposals_y1 = proposals[:, 1].unsqueeze(1)  
	proposals_x2 = proposals[:, 2].unsqueeze(1)  
	proposals_y2 = proposals[:, 3].unsqueeze(1)  
	  
	reference_boxes_x1 = reference_boxes[:, 0].unsqueeze(1)  
	reference_boxes_y1 = reference_boxes[:, 1].unsqueeze(1)  
	reference_boxes_x2 = reference_boxes[:, 2].unsqueeze(1)  
	reference_boxes_y2 = reference_boxes[:, 3].unsqueeze(1)  
	  
	# implementation starts here  
	# parse widths and heights  
	ex_widths = proposals_x2 - proposals_x1  
	ex_heights = proposals_y2 - proposals_y1  
	# parse coordinate of center point  
	ex_ctr_x = proposals_x1 + 0.5 * ex_widths  
	ex_ctr_y = proposals_y1 + 0.5 * ex_heights  
	  
	gt_widths = reference_boxes_x2 - reference_boxes_x1  
	gt_heights = reference_boxes_y2 - reference_boxes_y1  
	gt_ctr_x = reference_boxes_x1 + 0.5 * gt_widths  
	gt_ctr_y = reference_boxes_y1 + 0.5 * gt_heights  
	  
	targets_dx = wx * (gt_ctr_x - ex_ctr_x) / ex_widths  
	targets_dy = wy * (gt_ctr_y - ex_ctr_y) / ex_heights  
	targets_dw = ww * torch.log(gt_widths / ex_widths)  
	targets_dh = wh * torch.log(gt_heights / ex_heights)  
	  
	targets = torch.cat((targets_dx, targets_dy, targets_dw, targets_dh), dim=1)  
	return targets
def encode_single(reference_boxes,proposals):
	dtype = reference_boxes.dtype  
	device = reference_boxes.device  
	weights = torch.as_tensor(self.weights, dtype=dtype, device=device)  
	targets = encode_boxes(reference_boxes, proposals, weights)
	
	return targets
def encode(self,reference_boxes,proposals):
	# 统计每张图像的anchors个数，方便后面拼接在一起处理后在分开  
	# reference_boxes和proposal数据结构相同  
	boxes_per_image = [len(b) for b in reference_boxes]  
	reference_boxes = torch.cat(reference_boxes, dim=0)  
	proposals = torch.cat(proposals, dim=0)  
	  
	# targets_dx, targets_dy, targets_dw, targets_dh  
	targets = self.encode_single(reference_boxes, proposals)  
	return targets.split(boxes_per_image, 0)
```

### 计算损失

首先，前面我们得到了代表有效anchor的labels标签，取值有-1，0和1，通过`fg_bg_sampler`方法，选择正负样本即选择标签是0和1的样本，这里一共选取256个样本计算损失，初始其中正负样本占比各一半，如果正样本不够，则使用全部的正样本，负样本同理。

```python 
loss_objectness, loss_rpn_box_reg = self.compute_loss(  
    objectness, pred_bbox_deltas, labels, regression_targets  
)

def smooth_l1_loss(input,target,beta=1./9,size_average=True):
	n = torch.abs(input - target)  
	# cond = n < beta  
	cond = torch.lt(n, beta)
	#这里，如果两个之差小于beta，使用L2 loss计算并用beta参数调节  
	loss = torch.where(cond, 0.5 * n ** 2 / beta, n - 0.5 * beta)  
	if size_average:  
	    return loss.mean()  
	return loss.sum()
	
def compute_loss(self,objectness, pred_bbox_deltas, labels,
regression_targets):
	# 按照给定的batch_size_per_image, positive_fraction选择正负样本  
	sampled_pos_inds, sampled_neg_inds = self.fg_bg_sampler(labels)  
	# 将一个batch中的所有正负样本List(Tensor)分别拼接在一起，并获取非零位置的索引  
	# sampled_pos_inds = torch.nonzero(torch.cat(sampled_pos_inds, dim=0)).squeeze(1)  
	sampled_pos_inds = torch.where(torch.cat(sampled_pos_inds, dim=0))[0]  
	# sampled_neg_inds = torch.nonzero(torch.cat(sampled_neg_inds, dim=0)).squeeze(1)  
	sampled_neg_inds = torch.where(torch.cat(sampled_neg_inds, dim=0))[0]  
	  
	# 将所有正负样本索引拼接在一起  
	sampled_inds = torch.cat([sampled_pos_inds, sampled_neg_inds], dim=0)  
	objectness = objectness.flatten()  
	  
	labels = torch.cat(labels, dim=0)  
	regression_targets = torch.cat(regression_targets, dim=0)  
	  
	# 计算边界框回归损失  
	box_loss = det_utils.smooth_l1_loss(  
	    pred_bbox_deltas[sampled_pos_inds],  
	    regression_targets[sampled_pos_inds],  
	    beta=1 / 9,  
	    size_average=False,  
	) / (sampled_inds.numel())  
	  
	# 计算目标预测概率损失  
	objectness_loss = F.binary_cross_entropy_with_logits(  
	    objectness[sampled_inds], labels[sampled_inds]  
	)  
	  
	return objectness_loss, box_loss
```

## ROI-Heads

在`FasterRCNN`框架中，会初始化`box_head`和`box_predictor`两个模块，分别是用于展平处理和预测（包括类别概率和坐标偏移量），将他们传入进`RoIHeads`模块中。

```python
Class FasterRCNN(FasterRCNNBase):
	def __init__(...):
		
		...
		#  Multi-scale RoIAlign pooling  
		if box_roi_pool is None:  
		    box_roi_pool = MultiScaleRoIAlign(  
		        featmap_names=['0', '1', '2', '3'],  # 在哪些特征层进行roi pooling，  
		        # 最后一个pooling层加不加都对结果精度影响不大，大部分特征都集中在1,2,3层  
		        output_size=[7, 7],  
		        sampling_ratio=2)#该函数底层是封装好的，无法查看。该方法相比于roi pooling更准确，roi pooling 会涉及取整  
  
		# fast RCNN中roi pooling后的展平处理两个全连接层部分  
		if box_head is None:  
		    resolution = box_roi_pool.output_size[0]  # 默认等于7  
		    representation_size = 1024  
		    box_head = TwoMLPHead(  
		        out_channels * resolution ** 2,  
		        representation_size  
		    )  
  
		# 在box_head的输出上预测部分  
		if box_predictor is None:  
		    representation_size = 1024  
		    box_predictor = FastRCNNPredictor(  
		        representation_size,  
		        num_classes)#这里的classes加上了背景
		        
		roi_heads=RoIHeads(
			box_roi_pool, box_head, box_predictor,  
			box_fg_iou_thresh, box_bg_iou_thresh,  # 0.5  0.5  
			box_batch_size_per_image, box_positive_fraction,  # 512  0.25  
			bbox_reg_weights,  
			box_score_thresh, box_nms_thresh, box_detections_per_img #0.05  0.5  100
		)


class RoIHeads(...):
	def forward(self,features,proposals,image_shapes,targets):
		
		...
		if self.training:
		# 划分正负样本，统计对应gt的标签以及边界框回归信息
			proposals,labels,regression_targets=
			self.select_training_samples(
				proposals,targets
			)
		
		else:
			labels=None
			regression_targets=None
			
		#将采集的样本通过Multi-scale RoIAlign pooling层
		box_features=self.box_roi_pool(features,proposals,image_shapes)
		
		#通过roi_pooling后的两层全连接层
		box_features=self.box_head(box_features)
		
		#分别预测目标类别和边界框回归参数
		class_logits,box_regression=self.box_predictor(box_features)
		
		result = torch.jit.annotate(List[Dict[str, torch.Tensor]], [])  
		losses = {}  
		if self.training:  
		    assert labels is not None and regression_targets is not None  
		    loss_classifier, loss_box_reg = fastrcnn_loss(  
		        class_logits, box_regression, labels, regression_targets)  
		    losses = {  
		        "loss_classifier": loss_classifier,  
		        "loss_box_reg": loss_box_reg  
		    }  
		else:  
		    boxes, scores, labels =
		    self.postprocess_detections(class_logits, box_regression,
		    proposals, image_shapes)  
		    num_images = len(boxes)  
		    for i in range(num_images):  
		        result.append(  
		            {  
		                "boxes": boxes[i],  
		                "labels": labels[i],  
		                "scores": scores[i],  
		            }  
		        )
```

### 选择样本

输入的`targets`是一个list，里面的元素是各个图片的字典信息，包括`boxes`和`labels`等有用信息，`proposals`也是一个列表，里面的元素是各个图片中经过`rpn-proposals`提供的经过筛选过的`prososals`。

在训练的时候并不是使用来自RPN-Proposals的全部`proposals`，而是选取部分样本进行预测和计算损失，使用的方法就是`select_training_samples`。

**注意：在最开始的阶段，其实proposals中能和targets匹配到的正样本是很少的，为了加快训练，将gt box也添加进proposals中，假设极端情况：proposals中没有正样本，那么添加了gt box后这些添加的gt box就是正样本，然后进行预测，预测得到的边界框回归参数是偏移量，理论上来说，这些偏移量的值应该为0，因为这些proposals中的正样本是gt box，不过网络的预测在最开始的阶段不会为0，这个时候就可以计算正样本的损失了，不然最开始的阶段网络无法更新优化对边界框的预测结果，或者更新的很慢（由于缺少足够的正样本）。**

将`targets`拼接到`proposals`后，需要为`proposals`分配`gt_box`并划分正负样本，这两步的操作和在`rpn-proposals`中是一样的，复用了对应的方法，并按照训练时的标准采样正负样本，

遍历每张图像时需要做的操作有
- 获取每张图像的经过采样后的正负样本的索引
- 根据索引得到对应正负样本的proposals
- 根据索引得到对应正负样本的真实类别
- 获取每张图片的经过采样后的正负样本的gt索引信息
- 根据gt的索引信息得到对应正负样本的gt box信息

之后，根据gt和proposals计算边框的回归参数（针对gt的），之后返回没有经过采样的凭过gt box的全部proposals，存有正负样本信息掩膜的对应gt的labels和经过采样后计算得到的边界框回归参数。

```python
def select_training_samples(self,
							proposals,  # type: List[Tensor]
							targets     # type: Optional[List[Dict[str, Tensor]]]
							):
	# type: (...) -> Tuple[List[Tensor], List[Tensor], List[Tensor]]
	"""
	划分正负样本，统计对应gt的标签以及边界框回归信息
	list元素个数为batch_size
	Args:
		proposals: rpn预测的boxes
		targets:

	Returns:

	"""

	# 检查target数据是否为空
	self.check_targets(targets)
	# 如果不加这句，jit.script会不通过(看不懂)
	assert targets is not None

	dtype = proposals[0].dtype
	device = proposals[0].device

	# 获取标注好的boxes以及labels信息
	gt_boxes = [t["boxes"].to(dtype) for t in targets]
	gt_labels = [t["labels"] for t in targets]

	# append ground-truth bboxes to proposal
	# 将gt_boxes拼接到proposal后面
	proposals = self.add_gt_proposals(proposals, gt_boxes)

	# get matching gt indices for each proposal
	# 为每个proposal匹配对应的gt_box，并划分到正负样本中
	matched_idxs, labels = self.assign_targets_to_proposals(proposals, gt_boxes, gt_labels)
	# sample a fixed proportion of positive-negative proposals
	# 按给定数量和比例采样正负样本
	sampled_inds = self.subsample(labels)
	matched_gt_boxes = []
	num_images = len(proposals)
	
	
	for img_id in range(num_images):
		# 获取每张图像的正负样本索引
		img_sampled_inds = sampled_inds[img_id]
		# 获取对应正负样本的proposals信息
		proposals[img_id] = proposals[img_id][img_sampled_inds]
		# 获取对应正负样本的真实类别信息
		labels[img_id] = labels[img_id][img_sampled_inds]
		# 获取对应正负样本的gt索引信息
		matched_idxs[img_id] = matched_idxs[img_id][img_sampled_inds]

		gt_boxes_in_image = gt_boxes[img_id]
		if gt_boxes_in_image.numel() == 0:
			gt_boxes_in_image = torch.zeros((1, 4), dtype=dtype, device=device)
		# 获取对应正负样本的gt box信息
	matched_gt_boxes.append(gt_boxes_in_image[matched_idxs[img_id]])

	# 根据gt和proposal计算边框回归参数（针对gt的）
	regression_targets = self.box_coder.encode(matched_gt_boxes, proposals)
	return proposals, labels, regression_targets

```

### ROI pooling层

为什么会需要`roi_pooling`

在经过`backbone`输出后的特征层，如果有有`FPN`结构的话，特征层是多个尺度的，而经由`RPN`生成的`proposals`是建立在原图的尺度上的，为了连接好之后的预测层，需要将这些特征层进行缩放，为了集中更有用的信息，选择的是只选择那些`proposals`所对应着的特征图上的相关区域，然后将这些区域进行缩放后传入后续的两个全连接层中。但是，不同的特征层的大小是不同的，全部的`proposals`也是不同的大小，该怎么统一好输入进全连接层中的维度，这就需要`roi_pooling`层。

图中的区域假设是由一个`proposal`映射到特征图上的一个框选的区域称作*特征矩阵*，`roi_pooling`所做的操作就是将这个区域划分成一个比如说`7x7`的大小，然后使用一个`pooling`层进行过滤，不论最初的这个框选的区域有各个大小，最终都被采样成一个`7x7`高宽的特征图作为全连接层的输入。比如如果有2000个`proposals`，无论这些`proposals`的形状大小是多少，最终输入进全连接层的时候会被采样成`[2000,c,7,7]`这样的类似的形状。从而让输入图像的尺寸不再受到限制。

![2026-04-18 1731--faster_rcnn-roi_pooling](/assets/images/2026/faster-rcnn/11.png)

![2026-04-18 1731--faster_rcnn roi_pooling2](/assets/images/2026/faster-rcnn/12.png)

`roi_pooling`层的输入有两个
- `backbone`生成的一系列原始特征图
- 由RPN网络生成的`proposals`，大小各不同
该层使用的是`maskrcnn`中提出的`roialign`方式2026-06-02 2111--mask rcnn，其实现是经过`torchvision`封装好的。普通的`roi_pooling`涉及到取整的问题，而`roialign`则通过双线性插值规避了取整问题。

###  全连接层

经过`roi_pooling`后，通过两个全连接层计算特征

```python
def forward(self,x):
	x=x.flatten(start_dim=1)
	x=F.relu(self.fc6(x))
	x=F.relu(self.fc7(x))
	return x
```

### 类别预测和边界框回归参数

类别损失和边界框回归参数都是通过一个各自的线性层计算得到，**结果是row logits，即没有经过激活函数激活**

```python
class FastRCNNPredictor(nn.Module):  
    """  
    Standard classification + bounding box regression layers    for Fast R-CNN.  
    Arguments:        in_channels (int): number of input channels        num_classes (int): number of output classes (including background)    """  
    def __init__(self, in_channels, num_classes):  
        super(FastRCNNPredictor, self).__init__()  
        self.cls_score = nn.Linear(in_channels, num_classes)  
        self.bbox_pred = nn.Linear(in_channels, num_classes * 4)  
  
    def forward(self, x):  
        if x.dim() == 4:  
            assert list(x.shape[2:]) == [1, 1]  
        x = x.flatten(start_dim=1)  
        scores = self.cls_score(x)  
        bbox_deltas = self.bbox_pred(x)  
  
        return scores, bbox_delta
```

### 损失计算

```python 

def faster_loss(...):
	labels = torch.cat(labels, dim=0)  
	regression_targets = torch.cat(regression_targets, dim=0)  
	  
	# 计算类别损失信息  
	classification_loss = F.cross_entropy(class_logits, labels)  
	  
	# get indices that correspond to the regression targets for  
	# the corresponding ground truth labels, to be used with  
	# advanced indexing  
	# 返回标签类别大于0的索引  
	# sampled_pos_inds_subset = torch.nonzero(torch.gt(labels, 0)).squeeze(1)  
	sampled_pos_inds_subset = torch.where(torch.gt(labels, 0))[0]  
	  
	# 返回标签类别大于0位置的类别信息  
	labels_pos = labels[sampled_pos_inds_subset]  
	  
	# shape=[num_proposal, num_classes]  
	N, num_classes = class_logits.shape  
	box_regression = box_regression.reshape(N, -1, 4)  
	  
	# 计算边界框损失信息  
	box_loss = det_utils.smooth_l1_loss(  
	    # 获取指定索引proposal的指定类别box信息  
	    box_regression[sampled_pos_inds_subset, labels_pos],  
	    regression_targets[sampled_pos_inds_subset],  
	    beta=1 / 9,  
	    size_average=False,  
	) / labels.numel()  
	  
	return classification_loss, box_loss
```

### 后处理

后处理流程包括
（1）根据proposal以及预测的回归参数计算出最终bbox坐标  
（2）对预测类别结果进行softmax处理
（3）裁剪预测的boxes信息，将越界的坐标调整到图片边界上  
（4）移除所有背景信息 
（5）移除低概率目标 
（6）移除小尺寸目标  
（7）执行nms处理，并按scores进行排序  
（8）根据scores排序返回前topk个目标

**其中移除低概率目标的含义是，在预测时会基于1000个`proposals`，每个`proposal`预测20类别的框，一共有80个回归参数，所以一共有20000个框，每个`proposal`中这20个框，每个框有各自对应的类别的概率分数，将这些打包后一共有20000个概率分数，移除掉这20000个概率分数中值小于阈值的低概率分数，剩下的就是高概率分数。在这个过程中可能会出现以下可能，
- 某个`proposal`框，它对应的计算得到的20个预测框，它的20个类别的概率分数中，其中一个类别的得分接近1，其它的都小于这个阈值，那么这个`proposal`框只保留这个得分接近1的类别的预测框
- 某个`proposal`框，它的20个类别的概率分数中，有多于1个的类别的得分是高于这个阈值的，那么这个`proposal`框只保留这些类别的预测框，剩下的类别的移除
- 某个`proposal`框，它的20个类别的概率分数近似均匀分布，即所有的类别的得分都小于这个阈值，那么这个`proposal`框的全部预测框都移除

经过这样的移除低概率目标后，剩下的就是高概率得分的预测框。

同样的逻辑，接下来是移除小目标类别，并应用非极大值抑制处理，最后筛选出前topk个预测目标框，这些目标框中**可能存在是来自于同一个`proposal`框计算得到的预测框，即这些目标框都源自于同一个`proposal`框。**

**总结：一个预测框对应一个单独的类别，不会有一个预测框对应多个可能类别的情况，之所以会有这种错觉是没有分清`proposals`和基于`proprosals`计算得到的预测框的关系，简而言之是用`proposals`替换了预测框的概念。

```python

# class_logtis [1000,21]，代表一共有1000个proposals，每个proposal有21个类别预测分数
# box_regression [1000,84]，代表一共有1000个基于proposals计算得到的预测边界框归回参数，每个proposal有21个类别的4个边界框一共84个边界框回归参数
# proposals [Tensor[1000,4]]，代表一共有1000个proposals，然后每个proposals有x,y,w,h这4个参数
# image_shapes 800,800

# pred_boxes [1000,21,4]，由box_regression和proposals计算得到的预测框，按照类别进行拆分
# pred_scores [1000,21]，经过softmax处理归一化的预测类别分数

# labels=labels.view(1,-1).expand_as(scores) [1000,21]，代表一共有1000个proposals，每个proposals有21个潜在的类别可能
# boxes = boxes[:, 1:]  [1000,20,4]，去除0背景值
# scores = scores[:, 1:]  [1000,20]
# labels = labels[:, 1:] [1000,20]

#boxes = boxes.reshape(-1, 4)  [20000,4]，代表将这些1000个预测框和每个预测框下的20个类别划分到一个维度上面，这样一共就有2w个预测框
#scores = scores.reshape(-1)  [20000,]
#labels = labels.reshape(-1) [20000,]

#inds = torch.where(torch.gt(scores, self.score_thresh))[0]  
#boxes, scores, labels = boxes[inds], scores[inds], labels[inds]

#keep = box_ops.remove_small_boxes(boxes, min_size=1.)  
#boxes, scores, labels = boxes[keep], scores[keep], labels[keep]

# 执行nms处理，执行后的结果会按照scores从大到小进行排序返回
#keep = box_ops.batched_nms(boxes, scores, labels, self.nms_thresh)
#keep = keep[:self.detection_per_img]  
#boxes, scores, labels = boxes[keep], scores[keep], labels[keep]
```