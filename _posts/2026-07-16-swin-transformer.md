---
layout: post
title:  "Swin-Transformer"
date:   2026-07-16 23:38:00 +0800
tag: 人工智能
published: true
---
swin-transformer和vit在写代码的时候的最大不同就是，swin-transformer因为有下采样和划分window的概念，所以需要一直转换回特征图，划分好window后再转回token形式。
# 如何计算Attention复杂度

- 计算qkv时（多头也是合在一起计算的），假设输入序列是`[B,L,C]`，权重矩阵是`[C,3*C]`，计算复杂度是$3LC^2$
- 计算`q@k.T`时，`[L,C]@[C,L]`，计算复杂度是$L^2C$
- 计算概率值和v的乘积，计算复杂度是$L^2C$
- 计算投影时，计算复杂度是$LC^2$
- 总的计算复杂度是$4LC^2+2L^2C$

# 如何构建Window MHSA并计算其复杂度

- 将patch组成的图片进一步划分成一个个更大的window
	- 首先需要将3维的patch_embedding转换成图片格式，以patch为单位的图片高宽
	- 使用unfold将patch划分成window
- 在每个window内部计算MHSA
	- window数目可以和batch size一样统一对待，这里的window之间没有交互计算
	- 关于复杂度
		- 假设窗的边长为W，那么计算每个窗口的总体复杂度是$4W^2C^2+2W^4C$(将L替换成$W^2$)
		- 假设patch(token)的总数目是L，那么窗的数据为$\frac{L}{W^2}$，即一个窗口中有$W^2$个patch(token)
		- 因此，W-MHSA的总体复杂度是$4LC^2+2LW^2C$
	- 此处不需要计算mask
	- 将计算结果转换成带window的四维张量格式
- 复杂度对比
	- MHSA：$4LC^2+2L^2C$
	- W-MHSA：$4LC^2+2LW^2C$

这里，num_window合并到了batch维度里面，所以每个窗口是独立计算其各个patch的注意力的。

```python
def window_mhsa(patch_embed,window_size=7,mhsa):
	#[B,196,768]
	B,num_patchs,patch_dim=patch_embed.shape
	patch_img=num_patchs.sqrt()#14
	patch=patch_embed.transpose(-1,-2).reshape(B,patch_dim,patch_img,patch_img)#[B,768,14,14]
	window_patch=F.unfold(patch,kernel=(window_size,window_size),stride=(window_size,window_size)).transpose(-1,-2)#[B,4,49*768]
bs,num_window,patch_depth_times_num_patch_in_window=windos_path.shape
	window_patch=window_patch.reshape(bs*num_window,C,-1).transpose(-1,-2)
	attn_prob,output=mhsa(window_patch)
	output.reshape(bs,num_window,-1,C)
	return output
```

![2026-07-16 2338--Swin-Transformer](/assets/images/2026/swin-transformer/01.png)

为了让不同的窗口有交互计算，对每个窗口重新划分，第二个图中，变成了9个窗口，其中只有5号窗口能完整地计算，5号窗口现在的角色是计算四个角的注意力，达成了之前不同窗口的信息交互计算，其它窗口都需要填充0值。为了减少计算量，不填充0值，采用偏移的方式，将左上角往右下角移动，具体是先将左边的列向右翻转，再将上方的行向下翻转。这样就只需要4个窗口，但是有三个窗口需要采用掩膜计算注意力。计算完成后再反向翻转还原。

# 如何构建Shift Window MHSA及其Mask

- 将上一步的W-MHSA的结果转换成图片格式
- 假设已经做了新的window划分，这一步叫做shift-window
- 为了保持window数量不变从而高效计算，需要将图片的patch往左和往上各自滑动半个窗口的大小，保持patch所属window类别不变
- 将图片patch还原成window的数据格式
- 优于cycle shift后，每个window虽然形状规整，但是部分window中存在原本不属于同一个窗口的patch，所以需要生成mask
- 如何生成Mask
	- 首先构建一个shift window的patch所属的window类别矩阵
	- 对该矩阵进行同样的往左和往上各自滑动半个窗口大小的步长操作
	- 通过unfold操作得到`[bs,num_window,num_patch_in_window]`形状的类别矩阵
	- 对该矩阵进行扩维成`[bs,num_window,num_patch_in_window,1]`
	- 将该矩阵和其转置矩阵进行作差，得到同类关系矩阵（为0的位置上的patch属于同类，否则不属于同类）
	- 对同类关系矩阵中非零的位置用负无穷数进行填充，对于0的位置用0去填充，这样就构建好了MHSA所需要的mask
	- 此mask的形状为`[bs,num_window,num_patch_in_window,patch_depth]`
- 将window转换成三维的格式，`[bs*num_window,num_patch_in_window,patch_depth]`
- 将注意力输出转换成图片patch格式，`[bs,num_window,num_patch_in_window,patch_depth]`
- 为了恢复位置，需要将图片的patch往右和往下各自滑动半个窗口大小的步长，至此，SW-MHSA计算完毕

解释下这里的同类关系矩阵是什么意思，矩阵和其转置做差，相同的代表其是属于同一个窗口中的，不同的代表其是属于不同的窗口，计算注意力的时候需要掩膜掉。



这里关键的是`x = x.view(B, H // window_size, window_size, W // window_size, window_size, C)`，不能写成`x = x.view(B, H // window_size, W // window_size, window_size,window_size, C)`，原因是
- 张量拆分顺序和空间排布顺序不一致
- 原始张量维度含义：`[B, 整张图高度H, 整张图宽度W, C]` `H` 是连续的行维度，`W` 是连续的列维度。`view(B, H_m, W_m, M, M, C)` 等价于：把**高度 H 切成 H_m 份**，同时**宽度 W 切成 W_m 份**，但拆分顺序是：`B, 高度分块数, 宽度分块数, 单块高度, 单块宽度, C`这种拆分会打乱像素空间邻接关系，无法取出连续正方形窗口。
- `view` 只能**按内存连续顺序切分维度**，不能改变维度先后顺序；
- 原图 `H`（行）、`W`（列）是独立连续维度，必须先拆 `H→H_m,M`、再拆 `W→W_m,M`，再通过 `permute` 把窗口的行、列维度聚拢到一起，才能得到空间连续的正方形窗口；直接写成 `view(B,H_m,W_m,M,M,C)` 会破坏像素空间邻接，窗口像素错乱。

也可以写成使用F.unfold的形式，只是F.unfold的速度比较慢。

```python
def window_partition(x, window_size: int):  
    """  
    将feature map按照window_size划分成一个个没有重叠的window  
    Args:        x: (B, H, W, C)        window_size (int): window size(M)  
    Returns:        windows: (num_windows*B, window_size, window_size, C)    """    B, H, W, C = x.shape  
    x = x.view(B, H // window_size, window_size, W // window_size, window_size, C)  
    # permute: [B, H//Mh, Mh, W//Mw, Mw, C] -> [B, H//Mh, W//Mh, Mw, Mw, C]  
    # view: [B, H//Mh, W//Mw, Mh, Mw, C] -> [B*num_windows, Mh, Mw, C]    windows = x.permute(0, 1, 3, 2, 4, 5).contiguous().view(-1, window_size, window_size, C)  
    return windows
```

mask的创建，这里创建了h_slices和w_slices元组，元素是slice对象，和切片索引一个用处。`A[0:-1,1]`和`A[slice(0,-1,1)]一样。
```python 
def create_mask(self, x, H, W):  
    # calculate attention mask for SW-MSA  
    # 保证Hp和Wp是window_size的整数倍  
    Hp = int(np.ceil(H / self.window_size)) * self.window_size  
    Wp = int(np.ceil(W / self.window_size)) * self.window_size  
    # 拥有和feature map一样的通道排列顺序，方便后续window_partition  
    img_mask = torch.zeros((1, Hp, Wp, 1), device=x.device)  # [1, Hp, Wp, 1]  
    h_slices = (slice(0, -self.window_size),  
                slice(-self.window_size, -self.shift_size),  
                slice(-self.shift_size, None))  
    w_slices = (slice(0, -self.window_size),  
                slice(-self.window_size, -self.shift_size),  
                slice(-self.shift_size, None))  
    cnt = 0  
    for h in h_slices:  
        for w in w_slices:  
            img_mask[:, h, w, :] = cnt  
            cnt += 1  
  
    mask_windows = window_partition(img_mask, self.window_size)  # [nW, Mh, Mw, 1]  
    mask_windows = mask_windows.view(-1, self.window_size * self.window_size)  # [nW, Mh*Mw]  
    attn_mask = mask_windows.unsqueeze(1) - mask_windows.unsqueeze(2)  # [nW, 1, Mh*Mw] - [nW, Mh*Mw, 1]  
    # [nW, Mh*Mw, Mh*Mw]    attn_mask = attn_mask.masked_fill(attn_mask != 0, float(-100.0)).masked_fill(attn_mask == 0, float(0.0))  
    return attn_mask
```
# 相对位置编码

相对位置编码在计算完`q@k.T/sqrt(head_dim)`之后相加
![2026-07-16 2338--Swin-Transformer-relative position index](/assets/images/2026/swin-transformer/02.png)

以`win_size=2`为例，在该window中，
可以看到，一共有9个不同的相对位置索引信息，对应了9个不同的相对位置编码。继续将二维的相对位置索引转换成一维的相对位置索引，
![2026-07-16 2338--Swin-Transformer-1](/assets/images/2026/swin-transformer/03.png)
![2026-07-16 2338--Swin-Transformer-2](/assets/images/2026/swin-transformer/04.png)
![2026-07-16 2338--Swin-Transformer-3](/assets/images/2026/swin-transformer/05.png)

这个相对位置编码的表格的长度就是转换成1维的相对位置索引的值域范围`[0,8]`一共9个值，它等于$(2win_{size}-1)^2$。
```python
# define a parameter table of relative position bias  
self.relative_position_bias_table = nn.Parameter(  
    torch.zeros((2 * window_size[0] - 1) * (2 * window_size[1] - 1), num_heads))  # [2*Mh-1 * 2*Mw-1, nH]  
  
# get pair-wise relative position index for each token inside the window  
coords_h = torch.arange(self.window_size[0])  
coords_w = torch.arange(self.window_size[1])  
coords = torch.stack(torch.meshgrid([coords_h, coords_w], indexing="ij"))  # [2, Mh, Mw]  
coords_flatten = torch.flatten(coords, 1)  # [2, Mh*Mw]  
# [2, Mh*Mw, 1] - [2, 1, Mh*Mw]  
relative_coords = coords_flatten[:, :, None] - coords_flatten[:, None, :]  # [2, Mh*Mw, Mh*Mw]  
relative_coords = relative_coords.permute(1, 2, 0).contiguous()  # [Mh*Mw, Mh*Mw, 2]  
relative_coords[:, :, 0] += self.window_size[0] - 1  # shift to start from 0  
relative_coords[:, :, 1] += self.window_size[1] - 1  
relative_coords[:, :, 0] *= 2 * self.window_size[1] - 1  
relative_position_index = relative_coords.sum(-1)  # [Mh*Mw, Mh*Mw]  
self.register_buffer("relative_position_index", relative_position_index)
```

Reference

[Swin-Transformer论文代码复现](https://www.bilibili.com/video/BV1kF411v7vg/?spm_id_from=333.1387.search.video_card.click&vd_source=276daa9207bfc3366d4730ad90187a50)

[相对位置编码机制讲解](https://blog.csdn.net/qq_37541097/article/details/121119988?ops_request_misc=elastic_search_misc&request_id=7e7f3e45756536747a51c111c7978e01&biz_id=0&utm_medium=distribute.pc_search_result.none-task-blog-2~all~ElasticSearch~search_v2-1-121119988-null-null.541^v3^pc_search_result_blog5&utm_term=swin&spm=1018.2226.3001.4450)