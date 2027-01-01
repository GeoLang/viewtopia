<StyledLayerDescriptor version="1.0.0" xmlns:ogc="http://www.opengis.net/ogc">
  <NamedLayer>
    <Name>counties</Name>
    <UserStyle>
      <Name>population</Name>
      <Rule>
        <ogc:Filter>
          <ogc:PropertyIsBetween>
            <ogc:PropertyName>pop</ogc:PropertyName>
            <ogc:LowerBoundary><ogc:Literal>1000</ogc:Literal></ogc:LowerBoundary>
            <ogc:UpperBoundary><ogc:Literal>5000</ogc:Literal></ogc:UpperBoundary>
          </ogc:PropertyIsBetween>
        </ogc:Filter>
        <PolygonSymbolizer>
          <Fill><CssParameter name="fill">#EDF8B1</CssParameter></Fill>
        </PolygonSymbolizer>
      </Rule>
      <Rule>
        <ogc:Filter>
          <ogc:PropertyIsBetween>
            <ogc:PropertyName>pop</ogc:PropertyName>
            <ogc:LowerBoundary><ogc:Literal>9000</ogc:Literal></ogc:LowerBoundary>
            <ogc:UpperBoundary><ogc:Literal>20000</ogc:Literal></ogc:UpperBoundary>
          </ogc:PropertyIsBetween>
        </ogc:Filter>
        <PolygonSymbolizer>
          <Fill><CssParameter name="fill">#2C7FB8</CssParameter></Fill>
        </PolygonSymbolizer>
      </Rule>
    </UserStyle>
  </NamedLayer>
</StyledLayerDescriptor>
