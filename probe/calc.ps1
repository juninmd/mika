Add-Type -AssemblyName PresentationFramework
$keys = @(
 @('Porcentagem','percentButton','%'),@('Limpar entrada','clearEntryButton','CE'),@('Limpar','clearButton','C'),@('Backspace','backSpaceButton','<'),
 @('Sete','num7Button','7'),@('Oito','num8Button','8'),@('Nove','num9Button','9'),@('Multiplicar por','multiplyButton','x'),
 @('Quatro','num4Button','4'),@('Cinco','num5Button','5'),@('Seis','num6Button','6'),@('Menos','minusButton','-'),
 @("Tr$([char]0xEA)s",'num3Button','3'),@('Dois','num2Button','2'),@('Um','num1Button','1'),@('Mais','plusButton','+'),
 @('Positivo negativo','negateButton','+/-'),@('Zero','num0Button','0'),@('Separador decimal','decimalSeparatorButton',','),@('Igual a','equalButton','='))
$w = New-Object Windows.Window; $w.Title='Calculadora'; $w.Width=360; $w.Height=560; $w.Left=80; $w.Top=60; $w.Background='#202020'
$g = New-Object Windows.Controls.StackPanel; $w.Content=$g
$script:d = New-Object Windows.Controls.TextBlock; $script:d.FontSize=44; $script:d.Foreground='White'; $script:d.TextAlignment='Right'; $script:d.Margin='12'
$prefix = "A exibi$([char]0xE7)$([char]0xE3)o $([char]0xE9) "
function Show($t){ $script:d.Text=$t; [Windows.Automation.AutomationProperties]::SetName($script:d, $prefix+$t) }
[Windows.Automation.AutomationProperties]::SetAutomationId($script:d,'CalculatorResults')
Show '0'; $script:cur=''; $script:acc=[int64]0; $script:op=''
[void]$g.Children.Add($script:d)
$u = New-Object Windows.Controls.Primitives.UniformGrid; $u.Columns=4; [void]$g.Children.Add($u)
foreach($k in $keys){
  $b = New-Object Windows.Controls.Button; $b.Content=$k[2]; $b.Height=64; $b.Margin='2'; $b.FontSize=22; $b.Background='#3b3b3b'; $b.Foreground='White'; $b.Tag=$k[2]
  [Windows.Automation.AutomationProperties]::SetName($b,$k[0]); [Windows.Automation.AutomationProperties]::SetAutomationId($b,$k[1])
  $b.Add_Click({ $t=[string]$this.Tag
    if($t -match '^\d$'){ $script:cur+=$t; Show $script:cur }
    elseif($t -ceq 'C'){ $script:cur='';$script:acc=0;$script:op=''; Show '0' }
    elseif($t -ceq 'CE'){ $script:cur=''; Show '0' }
    elseif($t -in '+','-','x'){ $script:acc=[int64]$script:cur; $script:op=$t; $script:cur='' }
    elseif($t -eq '='){ $n=[int64]$script:cur; $r= if($script:op -eq '+'){$script:acc+$n}elseif($script:op -eq '-'){$script:acc-$n}else{$script:acc*$n}; $script:cur="$r"; Show "$r" } })
  [void]$u.Children.Add($b) }
$n = New-Object Windows.Controls.TextBox; $n.Margin='4'; $n.FontSize=18; [Windows.Automation.AutomationProperties]::SetName($n,"Anota$([char]0xE7)$([char]0xF5)es"); [void]$g.Children.Add($n)
[void]$w.ShowDialog()
