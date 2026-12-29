---
layout: post
title:  "图像生成"
date:   2026-08-18 15:21:00 +0800
tag: 人工智能
published: true
---
# 图像生成路线

![2026-08-18 1521--图像生成-常见模型-1](/assets/images/2026/image-generation/01.png)

但是这种方法太耗费时间了，

![2026-08-18 1521--图像生成-image-gpt](/assets/images/2026/image-generation/02.png)

但是，一步到位也存在问题，每一个像素独立绘制，没有关联。

![2026-08-18 1521--图像生成-一步到位生成全部pixel](/assets/images/2026/image-generation/03.png)

现在的图像生成模型，其原理都是在将高维采样得到的向量通过模型去映射到这样的一个分布上面，基于文字得到不同的影像结果。

![2026-08-18 1521--图像生成-采样映射解法](/assets/images/2026/image-generation/04.png)

从一个高斯分布中采样，然后通过模型，映射到一个影像集合分布中。

![2026-08-18 1521--图像生成-本质上的共同目标](/assets/images/2026/image-generation/05.png)

![2026-08-18 1521--图像生成-带文本的目标-1](/assets/images/2026/image-generation/06.png)


![2026-08-18 1521--图像生成-模型速览](/assets/images/2026/image-generation/07.png)

输入是一个向量，通过decoder得到图片，可是单独一个decoder无法训练，因为不知道向量对应那一张图片，于是引入Encoder，输入图片得到它的向量表达，再输入进decoder中，当然，encoder得到的向量不一定满足正态分布，所以还需要额外施加限制。
![2026-08-18 1521--图像生成-VAE](/assets/images/2026/image-generation/08.png)

流匹配模型，它的网络是特殊的，训练完后可以逆向从一个正态分布采样的图像反推回图像。这要求训练时的图像大小必须和实际输入的图片大小一致。
![2026-08-18 1521--图像生成-flow-based](/assets/images/2026/image-generation/09.png)

gan模型，引入一个判断器，当它的表现很差时，说明二者的分布很接近，decoder的效果很好。
![2026-08-18 1521--图像生成-GAN-1](/assets/images/2026/image-generation/10.png)

VAE、FLow-based和Diffusion都有一个Decoder。GAN则是站在另一个角度看待问题，和这三个模型不互斥，可以在Decoder后面加上一个判别器。
![2026-08-18 1521--图像生成-总结](/assets/images/2026/image-generation/11.png)

GAN它就像一个外挂一样，可以加到现有的生成模型上面。

![2026-08-18 1521--图像生成-加GAN](/assets/images/2026/image-generation/12.png)

模型类型
- TI2I,(text-image 2 image)，应用场景有产品封面图，图书插图，海报，UI设计等等
- TI2V,(text-image 2 video)，AI动漫、游戏短片

scaling law，伴随着大模型的出现，scaling law指随着规模的增加，模型的表现也会增加，而transformer天然适配scaling law。

基础路线
![2026-08-18 1521--图像生成-学习路线阶段1](/assets/images/2026/image-generation/13.png)

进阶路线
![2026-08-18 1521--图像生成--学习路线阶段2](/assets/images/2026/image-generation/14.png)


![2026-08-18 1521--图像生成--发展趋势](/assets/images/2026/image-generation/15.png)


# DDPM模型

^2315d0

## 架构体系

训练使用算法1的流程，重复地从样本集中选取一张图片，选择一个时间步t，通过前向加噪公式计算出该时间步加噪后的图像$x_{t}$，将$x_t$和t输入进模型中输出一个残差$\epsilon_{\theta}$，计算它和真实的采样的$\epsilon$之间的L2范数，并不断优化直到模型收敛。

推理时，从一个符合正态分布的噪声图像开始，使用模型对每一个时间步，预测噪声，然后执行去噪采样，最终得到输出结果。

![2026-08-18 1521--图像生成-DDPM训练](/assets/images/2026/image-generation/16.png)

![2026-08-18 1521--图像生成-denoise内部做的事](/assets/images/2026/image-generation/17.png)

在前向加噪过程中就生成了ground truth了。
![2026-08-18 1521--图像生成-训练时的真值](/assets/images/2026/image-generation/18.png)

加入文本信息。
![2026-08-18 1521--图像生成-加入文本](/assets/images/2026/image-generation/19.png)

文生图有3个部分组成，文本编码器、生成模型、一个Decoder。 ^4cfe60

![2026-08-18 1521--图像生成-文生图架构](/assets/images/2026/image-generation/20.png)

![2026-08-18 1521--图像生成-Stable diffusion](/assets/images/2026/image-generation/21.png)

![2026-08-18 1521--图像生成-Dalle](/assets/images/2026/image-generation/22.png)

![2026-08-18 1521--图像生成-Imagen](/assets/images/2026/image-generation/23.png)

Imagen文章中，对比了不同的文本编码器和Unet网络大小对结果的影响。

![2026-08-18 1521--图像生成-Imagen对比](/assets/images/2026/image-generation/24.png)

将真实图像、生成的图像通过一个CNN得到它的feature representation，假设这个表征是服从高斯分布的，然后计算一个FID距离，距离越小越好。
![2026-08-18 1521--图像生成-FID评估指标](/assets/images/2026/image-generation/25.png)

将图像和文本丢进CLIP，计算它们的对齐后的表征结果，如果距离近，则表现好。
![2026-08-18 1521--图像生成-CLIP score](/assets/images/2026/image-generation/26.png)

Decoder的训练有一个好处，可以使用无标注图片数据训练。具体的训练方式分两种情况，一种是中间产物是小图，训练时就将图片下采样为小图，然后让decoder把它还原成原图大小。

![2026-08-18 1521--图像生成-Decoder训练](/assets/images/2026/image-generation/27.png)

如果中间产物为latent repre，那么就需要一个encoder-decoder这样进行训练。

![2026-08-18 1521--图像生成-latent repre](/assets/images/2026/image-generation/28.png)

现在回到difussion模块，如果中间产物是潜在表征，那么训练的时候，噪声是加在经过一个encoder编码后的潜在表征上的。于是这个潜在表征现在成了最初的t0时刻的原始输入。

![2026-08-18 1521--图像生成-输出潜在表征的difussion模块](/assets/images/2026/image-generation/29.png)

![2026-08-18 1521--图像生成-融合文本的difussion模块](/assets/images/2026/image-generation/30.png)

![2026-08-18 1521--图像生成-解码过程](/assets/images/2026/image-generation/31.png)


我们的优化目标，最大似然就是最小化KL散度。
![2026-08-18 1521--图像生成-优化目标路径](/assets/images/2026/image-generation/32.png)

在VAE中，它的优化目标是最大化下界
![2026-08-18 1521--图像生成-VAE的优化目标](/assets/images/2026/image-generation/33.png)

VAE和DDPM的优化目标形式上是一致的。
![2026-08-18 1521--图像生成-VAE和DDPM的优化目标-1](/assets/images/2026/image-generation/34.png)
## 前向加噪

前向加噪的过程就是使用当前的图像乘上一个0和1之间的系数a，加上一个噪声项乘上一个0和1之间的系数b，就得到下一个时间步的加噪后的结果。这里的噪声项是服从标准正态分布的，乘上一个系数b，它的每一个对角线上的方差为$b^2$，满足各向同性正态分布。每个像素位置独立从该分布中采样得到噪声图像。

![2026-08-18 1521--图像生成-前向加噪](/assets/images/2026/image-generation/35.png)

![2026-08-18 1521--图像生成-实际的加噪](/assets/images/2026/image-generation/36.png)

### 前向单步和多步加噪公式

定义单步加噪公式，$x_t$和$x_t-1$都是高维向量，加噪系数满足$0<a_t<1$，$0<b_t<1$。

![2026-08-18 1521--图像生成-前向加噪推导](/assets/images/2026/image-generation/37.png)

化简当前的残差项的系数，令$a_{i}^2+b_{i}^2==1$，最终协方差是$1-(a_{t}a_{t-1}\dots a_{1})^2I$。当执行到T步时，T很大，最终的协方差趋近于单位阵，均值为0，实现了到T步加噪成为标准正态分布。

![2026-08-18 1521--图像生成-前向加噪-1](/assets/images/2026/image-generation/38.png)

这里令$\alpha_{i}=a_{i}^2,\beta_{i}=1-\alpha_{i}$。那么$x_{t}=\sqrt{ 1-\beta_{t} }x_{t-1}+\sqrt{ \beta_{t} }\epsilon_{t}$。那么$\beta_t$代表前向加噪的协方差系数，它取值范围是$(0,1)$。人为定义$\beta_t=10^{-4}$线性增长到$\beta_t=0.02$。
![2026-08-18 1521--图像生成-前向传播](/assets/images/2026/image-generation/39.png)

根据定义的单步加噪公式可以看出，前向加噪过程满足markov过程，未来的状态只取决于现在的状态，与过去无关。这里同样能推出相同的多步加噪的条件概率分布$q(x_t|x_0）$。

![2026-08-18 1521--图像生成-前向加噪-3](/assets/images/2026/image-generation/40.png)

从单步加噪公式和多步加噪公式分析，在单步加噪公式中，描述了$x_t$和$x_{t-1}$的关系，在加噪时希望一点点地引入噪声，所以$\alpha_{t}$需要趋近于1；在多步加噪公式中，描述了$x_t$和$x_{0}$的关系，此时二者由$\bar \alpha_{t}$决定，最终我们希望得到标准正态分布的噪声图像，所以就必须要求T的值要非常大才行。 ^87518d
## 反向去噪引入优化目标

实际上，反向去噪时，还会再次将去噪后的结果加上一个正态分布采样的噪声。
![2026-08-18 1521--图像生成-去噪流程](/assets/images/2026/image-generation/41.png)

为什么要在去噪时加上一个噪音呢，在语音合成中，推理时会开启dropout，在autoregressive模型中，会使用采样而不是直接去概率最大的那个token，在DDPM去噪时，也可以认为每一步都是一个autoregressive，加上噪音让模型输出具有多样性。
![2026-08-18 1521--图像生成-去噪时为什么要加噪音](/assets/images/2026/image-generation/42.png)
反向过程对应联合概率分布$p_{\theta}(x_{0:T})$，定义其反向过程也满足markov过程。每一步过程高斯转移概率分布由模型学习得到，初始状态为标准正态分布$p_({x_t})$。

![2026-08-18 1521--图像生成-反向去噪](/assets/images/2026/image-generation/43.png)

引入优化目标的对数形式，再结合jeson不等式可以简化问题。这里分子分母引入前向加噪推导的分布，将这个优化目标变成函数在该分布下的期望形式。其中这个分布就是引入的前向多步加噪公式。**注意，如果将加噪公式q反转，就成了去噪公式，这个是真值，而p则是模型拟合的去噪模型**

![2026-08-18 1521--图像生成-反向去噪-2](/assets/images/2026/image-generation/44.png)

![2026-08-18 1521--图像生成-反向去噪-1](/assets/images/2026/image-generation/45.png)
### 推导优化目标

我们的优化目标就是去提升Evidence的下界。

![2026-08-18 1521--图像生成-推导优化目标](/assets/images/2026/image-generation/46.png)

**红框中的处理，将q反转成了真实的去噪条件概率分布**，利用的是三元联合概率分布。

![2026-08-18 1521--图像生成-推导优化目标-2](/assets/images/2026/image-generation/47.png)

![2026-08-18 1521--图像生成-推导优化目标-1](/assets/images/2026/image-generation/48.png)

利用消去无关变量的思路，进一步化简。

![2026-08-18 1521--图像生成-推导优化目标-4](/assets/images/2026/image-generation/49.png)
利用重期望公式，进一步化简。
![2026-08-18 1521--图像生成-推导优化目标-5](/assets/images/2026/image-generation/50.png)
最后，根据KL散度公式化简。
![2026-08-18 1521--图像生成-推导优化目标-6](/assets/images/2026/image-generation/51.png)

![2026-08-18 1521--图像生成-推导优化目标-3](/assets/images/2026/image-generation/52.png)
### 推导反向去噪单步公式

最大化优化目标，就是最小化它的负值。

![2026-08-18 1521--图像生成-反向去噪单步公式](/assets/images/2026/image-generation/53.png)

推导$q(x_{t-1}|x_{t},x_{0})$，$p_{\theta}$是模型拟合的去噪模型，而$q(x_{t-1}|x_{t},x_{0})$是真实的去噪模型，多个高斯分布的乘积还是高斯分布，根据这个性质去求得$x_{t-1}$相关的系数项，化简到对应的形式就可以得到$q(x_{t-1}|x_{t},x_{0})$的概率密度表达公式。
![2026-08-18 1521--图像生成](/assets/images/2026/image-generation/54.png)

其中，按照多元正态分布的标准形式带入，之后化简去凑系数。

![2026-08-18 1521--图像生成-单步去噪-1](/assets/images/2026/image-generation/55.png)


![2026-08-18 1521--图像生成-单步去噪](/assets/images/2026/image-generation/56.png)

进一步化简，最终得到系数项。
![2026-08-18 1521--图像生成-单步去噪-2](/assets/images/2026/image-generation/57.png)

实际反向去噪生成图片时$x_{0}$是未知的，所以需要用前向推导的加噪公式中的$x_{t}$来表示$x_{0}$。 

![2026-08-18 1521--图像生成-单步去噪-3](/assets/images/2026/image-generation/58.png)

最终，生成图像时的单步反向去噪的采样形式是这样的，

![2026-08-18 1521--图像生成-单步去噪-4](/assets/images/2026/image-generation/59.png)
### 推导优化目标$L_{t-1}$项

我们已经推导出了单步反向去噪以及模型需要拟合的概率密度表达式，现在需要化简它们二者的KL散度表达式，最小化这个化简后的结果。

![2026-08-18 1521--图像生成-优化目标](/assets/images/2026/image-generation/60.png)

**化简后的KL散度公式，只和真实去噪模型的均值和模型拟合的均值的L2范数有关**
![2026-08-18 1521--图像生成-KL散度公式化简](/assets/images/2026/image-generation/61.png)

接着，我们将之前得到的模型真实的去噪和模型拟合的去噪的均值表达式代入，进行化简，最终得到的散度表达形式优化目标和前向加噪中的噪声项相关。
![2026-08-18 1521--图像生成-化简KL散度](/assets/images/2026/image-generation/62.png)
### 推导优化目标$L_{0}$项

接下来，我们需要去得到$L_0$的优化目标表达式

模型将图像从离散的$[0,255]$缩放到$[-1,1]$之间，这样两个像素的中心距离是$\frac{2}{255}$。从$x_1$到$x_0$的概率密度表达式则是高斯分布衍生的独立离散形式求得。根据这个示意图可以看出，当模型预测的均值距离真实值约近，这个离散化形式的概率密度值越大。
![2026-08-18 1521--图像生成-L0优化目标](/assets/images/2026/image-generation/63.png)

化简之后的结果，是两个噪声项的L2范数。
![2026-08-18 1521--图像生成-L0优化目标-1](/assets/images/2026/image-generation/64.png)

### 简化后优化目标

不过在DDPM论文中，将两个优化目标前的系数去掉会简化任务，所以最终的优化目标就是让模型去拟合单步加噪中的噪声项。

![2026-08-18 1521--图像生成-简化后的优化目标](/assets/images/2026/image-generation/65.png)

## 源码解析

###  解释 network.py 位置编码


这份 `network.py` 中的“位置编码”，更准确地说是**扩散时间步编码（timestep encoding）**。

它不是在告诉网络“图像中某个像素位于哪里”，而是在告诉网络：

> 当前输入的图片处于第几个加噪阶段，也就是现在到底有多“脏”。

所以它的真正作用不是描述像素位置，而是让去噪网络知道：

> “你现在面对的是第几步、什么噪声强度的图片，因此应该采用什么样的去噪策略。”

#### 1. 为什么要编码时间步 `t`

在 DDPM 中，同一张图片会经历逐步加噪：$[x_0 \rightarrow x_1 \rightarrow x_2 \rightarrow \cdots \rightarrow x_T]$

- \(x_0\)：原始图片
- \(x_t\)：第 \(t\) 步加噪后的图片
- \(x_T\)：接近纯噪声

网络接收到的是 \(x_t\)，需要预测其中的噪声。但不同时间步对应的噪声强度完全不同：

- `t=5` 时，图片可能还很清楚；
- `t=500` 时，图片可能已经非常模糊；
- `t=999` 时，图片可能接近纯噪声。

所以网络不能只看图片，还必须知道当前的 `t`：$\epsilon_\theta(x_t,t)$

位置编码的作用，就是把一个简单整数 `t`，转换成网络容易使用的向量。

---

#### 2. 第一步：把整数 `t` 编码成向量

初始化位置编码的地方是：

```python
self.pe = PositionalEncoding(n_steps, pe_dim)
```

例如：

```python
n_steps = 1000
pe_dim = 128
```

那么代码会提前构造一张大小为：$1000 \times 128$的编码表。表示每一个时间步，都有128种频率编码形成的128维高维向量。

可以把它想象成一本字典：

```text
时间步 0   → 一个 128 维向量
时间步 1   → 一个 128 维向量
时间步 2   → 一个 128 维向量
...
时间步 999 → 一个 128 维向量
```

##### 正弦和余弦编码

```python
i_seq = torch.linspace(0, max_seq_len - 1, max_seq_len)
j_seq = torch.linspace(0, d_model - 2, d_model // 2)
pos, two_i = torch.meshgrid(i_seq, j_seq)

pe_2i = torch.sin(pos / 10000**(two_i / d_model))
pe_2i_1 = torch.cos(pos / 10000**(two_i / d_model))
```

数学形式是：$PE(t,2i)=\sin\left(\frac{t}{10000^{2i/d}}\right)$   $PE(t,2i+1)=\cos\left(\frac{t}{10000^{2i/d}}\right)$
其中：
- \(t\)：扩散时间步；
- \(d\)：编码维度，即 `d_model` 或 `pe_dim`；
- \(i\)：不同的频率编号。

偶数维使用 `sin`，奇数维使用 `cos`。因此 `d_model` 必须是偶数：

```python
assert d_model % 2 == 0
```

之后，它把正弦和余弦交替排列：

```python
pe = torch.stack((pe_2i, pe_2i_1), 2).reshape(
    max_seq_len, d_model
)
```

最终一行大致是：

```text
PE(t) = [
    sin(低频),
    cos(低频),
    sin(稍高频),
    cos(稍高频),
    ...
]
```

不同维度使用不同频率，就像用很多只转速不同的钟表共同表示时间。即使两个时间步比较接近，它们的编码也会有细微且有规律的差异。

---

#### 3. 为什么不直接把整数 `t` 交给网络

假设直接输入：

```text
t = 500
```

网络看到的只是一个数字，很难从中提取丰富的时间关系。

而正弦位置编码会把它展开成：

```text
t = 500
    ↓
[0.12, -0.99, 0.48, 0.87, ...]
```

这样有几个优点：

1. 不同时间步有不同表示；
2. 相近时间步的表示也比较接近；
3. 同时包含短周期和长周期的变化；
4. 网络更容易学习“噪声程度随时间如何变化”。

它与 Transformer 的位置编码公式基本相同，只不过这里编码的不是单词位置，而是扩散时间步。

---

#### 4. 这里实际上把它做成了一张固定查找表

代码先创建了一个 `Embedding`：

```python
self.embedding = nn.Embedding(max_seq_len, d_model)
self.embedding.weight.data = pe
self.embedding.requires_grad_(False)
```

这表示：

- 用 `nn.Embedding` 保存整张编码表；
- 将权重设置为刚才计算的正弦、余弦编码；
- `requires_grad_(False)` 表示这张表不参与训练。

所以执行：

```python
t = self.pe(t)
```

本质上就是根据时间步进行查表。

例如输入：

```python
t.shape == [32]
```

其中保存了一个 batch 中32张图片各自的时间步：

```text
[12, 500, 37, 999, ...]
```

查表后得到：

```python
t.shape == [32, pe_dim]
```

如果 `pe_dim=128`，就是：

```python
[32] → [32, 128]
```

---

#### 5. 编码不能直接加到图片上

图片特征通常是四维张量：$x.shape=[N,C,H,W]$

例如：

```python
x.shape = [32, 20, 14, 14]
```

但时间编码是：

```python
t.shape = [32, 128]
```

两者形状不匹配。因此代码先用全连接层，把时间编码转换成与当前特征通道数相同的维度：

```python
pe = pe_linear(t)
```

假设当前特征有20个通道：

```text
[32, 128] → Linear → [32, 20]
```

然后改变形状：

```python
pe = pe_linear(t).reshape(n, -1, 1, 1)
```

得到：

```python
pe.shape = [32, 20, 1, 1]
```

最后：

```python
x = x + pe
```

根据 PyTorch 的广播机制：

```text
x:  [32, 20, 14, 14]
pe: [32, 20,  1,  1]
```

`pe` 会自动扩展到每一个空间位置：

```text
pe: [32, 20, 14, 14]
```

这意味着：

> 同一张图片的每个空间位置接收到相同的时间信息，但不同特征通道接收到的时间偏移可以不同。

这种做法很合理，因为一张图片整体处于同一个扩散时间步。
# Reference

[图像生成--霹雳巴拉wz](https://www.bilibili.com/video/BV1617T6iEGb/?spm_id_from=333.337.search-card.all.click&vd_source=276daa9207bfc3366d4730ad90187a50)

[知乎扩散模型公式推导](https://zhuanlan.zhihu.com/p/565901160)
[个人博客介绍扩散模型](https://zhouyifan.net/2023/07/07/20230330-diffusion-model/)

[GAN](https://www.youtube.com/watch?v=DQNNMiAP5lw&list=PLJV_el3uVTsMq6JEFPW35BCiOQTsoqwNw)
[VAE原理介绍](https://youtu.be/8zomhgKrsmQ)
[Flow-based](https://youtu.be/uXY18nzdSsM)

https://spaces.ac.cn/

[李宏毅-DDPM](https://www.bilibili.com/video/BV19EVUzrEF4?spm_id_from=333.788.videopod.episodes&vd_source=276daa9207bfc3366d4730ad90187a50&p=6)

[DDPM-OverView](https://arxiv.org/pdf/2208.11970.pdf)

[DDPM-语音合成](https://arxiv.org/abs/2009.00713)